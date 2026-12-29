#!/usr/bin/env python3
"""Generate Blood Objective-C bindings from mbt-objc2's generated MoonBit signatures.

Phase 1 translator (this script):
  mbt-objc2 generated/Foundation/foundation.generated.mbt
    --parse pub fn signatures-->  IR
    --type mapping + skiplist + inheritance + raise trampolines-->
    blood-ws/bindings/apple/foundation/{gen.blood,package.blood,coverage.json}

Stands in for a future `emit_blood` backend inside Objc2Tools consuming
HeaderIr directly (clang_ir.c output: selector/@encode/nullability verbatim).

Emission rules learned from live probes (see README + .scratch lane findings):
  - Selectors come from the generated body (`sel_register` literal), then
    `OBJC2_SEL` literals / pack-function names in the following extern decls,
    then validated snake-case reconstruction. Unconfirmable -> skiplist.
    (`gen.blood` must never contain a `::` selector: empty segments are
    always wrong; scripts/verify.sh gates on it.)
  - Bytes params cross as `@ptr name: [u8]` (single slot) + explicit length
    param. A bare `[u8]` slice param on an @objc op fails LLVM lowering.
  - Record-struct params (NsRange etc.) cross by value via `move` binder;
    a bare struct param crosses as pointer and corrupts the call.
  - Scalar `Ref[T]` params cross as `mut name: T` binders (no bridge).
  - NSStringEncoding is a `@repr(transparent)` wrapper + const table
    (sparse/duplicate values rule out fieldless enums).
  - Tuple returns / object `Out[T]` params (non-raise, when spec sets
    `bridge_out: true`) emit a C pack bridge (`bridge_out.m`, linked via
    `macos: Link { c_sources: [...] }`): tuple lane 0 / primary return is the
    C return word, remaining lanes and object outs ride one `@repr(C)` out
    struct crossed by `mut`; the Blood wrapper folds every out lane into its
    return tuple (`Option<Id<T>>` via the fork's `Id.from_raw_unchecked`).
    ObjC selectors for tuple methods carry one extra colon per extra lane;
    each lane's selector position is recovered from mbt-objc2's own .m pack
    body (its objc_msgSend argument order), falling back to trailing only
    when no pack body validates and the trailing heuristic passes.
    raise+object-Out/tuple combos stay skipped; raise+scalar-Ref crosses
    via the trampoline ctx (in-word + write-back to the `mut` param).
  - ArrayView params (the ObjC pointer+count selectors, e.g.
    `arrayWithObjects:count:`, `dictionaryWithObjects:forKeys:count:`) emit a
    plain-extern C bridge (`bridge.m`, `blood_<pkg>_<op>` symbols): the Blood
    op takes `@ptr <name>: [u64]` raw element words + trailing `count: u64`
    (single- and double-ArrayView forms, class +0 / init+new +1 Retained).
    Pure `@objc` ops cannot carry these (selector colon-count rule probed in
    patterns-probe; slice-of-Id params refused at access).
  - `raise CocoaError` methods (non-init families) emit a guarded trampoline:
    plain @objc op with a `mut` NSError** slot struct param (no `fails`
    clause — refused at lowering), a @c_fn body under objc.try_c_fn that
    memcpy-crosses a u64-word ctx (direct sends only, no closures in body),
    and a wrapper translating NSError to `fails { objc.Exception }`.
    Roots using wrappers must `provide { std.Unsafe }`.
  - Inherited methods are emitted per subclass (Blood Id<T> has no external
    upcast to Id<superclass>; fork helpers cover the common cases instead).
  - Custom subclasses (delegate pattern; spec `subclasses`): the generator
    emits OAClassBuilder-style registration via the fork's
    `objc.allocate_class`/`add_ivar`/`add_method`/`register_class`, per-method
    `@c_fn` IMP shells, typed alloc/new/init + method ops, and a C-global spy
    extern service (`subclass_bridge.m`, linked via `macos: Link`). IMP bodies
    run with a fresh `provide { ... }` per call: state crosses only via ivars
    (bare u64 slots) and the C-global spy — never via pure-Blood layer state
    (none crosses the `@c_fn` boundary). See FINDINGS.md in the round-4 lane
    for the full spec schema, IMP shapes, and retain discipline.
"""
import argparse
import json
import os
import re
from collections import Counter

DEFAULT_MBT = os.path.expanduser(
    "~/Workspace/github/mbt-objc2/generated/Foundation/foundation.generated.mbt"
)
DEFAULT_OUT = os.path.expanduser("~/Workspace/blood-objc/blood-ws/bindings/apple/foundation")

SCALARS = {
    "UInt64": "u64", "Int64": "i64", "UInt32": "u32", "Int32": "i32",
    "UInt16": "u16", "Int16": "i16", "Double": "f64", "Float": "f32",
    "Bool": "bool", "Unit": "()",
    "NSComparisonResult": "i64",
    "NSItemProviderRepresentationVisibility": "u64",
    "NSNumberFormatterStyle": "i64",
    "NSNumberFormatterBehavior": "i64",
    "NSNumberFormatterPadPosition": "i64",
    "NSNumberFormatterRoundingMode": "i64",
    "NSByteCountFormatterCountStyle": "i64",
    "NSFormattingContext": "i64",
    "NSProcessInfoThermalState": "i64",
    "NSTaskTerminationReason": "i64",
    "NSQualityOfService": "i64",
    "NSSearchPathDirectory": "i64",
    "NSComparisonPredicateModifier": "u64",
    "NSPredicateOperatorType": "u64",
    "NSCompoundPredicateType": "u64",
    "NSWindingRule": "i64",
    "NSLineCapStyle": "i64",
    "NSLineJoinStyle": "i64",
    "NSBezierPathElement": "i64",
    "NSTextAlignment": "i64",
    "NSLineBreakMode": "i64",
    "NSWritingDirection": "i64",
    "NSTextTabType": "i64",
    "NSCompositingOperation": "i64",
    "NSImageInterpolation": "i64",
    "NSColorRenderingIntent": "i64",
    "NSImageCacheMode": "i64",
    "NSTIFFCompression": "i64",
    "NSImageResizingMode": "i64",
    "NSGlyph": "u32",
    "MTLPixelFormat": "u64",  # NS_ENUM(NSUInteger), MTLPixelFormat.h
    # --- BULK PROBE enum census (scratch copy only; see FINDINGS.md) ---
    # i64: enum_from_i64 cast evidence (AppKit+Foundation generated bodies) +
    # Int64 const-prefix evidence + enum_to_i64 param evidence.
    "NSAccessibilityCustomRotorSearchDirection": "i64",
    "NSAccessibilityCustomRotorType": "i64",
    "NSAccessibilityOrientation": "i64",
    "NSAccessibilityRulerMarkerType": "i64",
    "NSAccessibilitySortDirection": "i64",
    "NSAccessibilityUnits": "i64",
    "NSAlertStyle": "i64",
    "NSAnimationBlockingMode": "i64",
    "NSAnimationCurve": "i64",
    "NSApplicationActivationPolicy": "i64",
    "NSApplicationPrintReply": "i64",
    "NSApplicationTerminateReply": "i64",
    "NSAttributeType": "i64",
    "NSAttributedStringMarkdownInterpretedSyntax": "i64",
    "NSAttributedStringMarkdownParsingFailurePolicy": "i64",
    "NSBackgroundStyle": "i64",
    "NSBackingStoreType": "i64",
    "NSBezelStyle": "i64",
    "NSBorderType": "i64",
    "NSBoxType": "i64",
    "NSBrowserColumnResizingType": "i64",
    "NSBrowserDropOperation": "i64",
    "NSButtonType": "i64",
    "NSCalculationError": "i64",
    "NSCellAttribute": "i64",
    "NSCellImagePosition": "i64",
    "NSCellType": "i64",
    "NSCharacterCollection": "i64",
    "NSCollectionChangeType": "i64",
    "NSCollectionElementCategory": "i64",
    "NSCollectionLayoutSectionOrthogonalScrollingBehavior": "i64",
    "NSCollectionUpdateAction": "i64",
    "NSCollectionViewDropOperation": "i64",
    "NSCollectionViewItemHighlightState": "i64",
    "NSCollectionViewScrollDirection": "i64",
    "NSColorPanelMode": "i64",
    "NSColorSpaceModel": "i64",
    "NSColorSystemEffect": "i64",
    "NSColorType": "i64",
    "NSColorWellStyle": "i64",
    "NSComboButtonStyle": "i64",
    "NSControlBorderShape": "i64",
    "NSControlSize": "i64",
    "NSControlTint": "i64",
    "NSCorrectionIndicatorType": "i64",
    "NSCorrectionResponse": "i64",
    "NSDateComponentsFormatterUnitsStyle": "i64",
    "NSDateFormatterBehavior": "i64",
    "NSDateFormatterStyle": "i64",
    "NSDateIntervalFormatterStyle": "i64",
    "NSDatePickerMode": "i64",
    "NSDatePickerStyle": "i64",
    "NSDecodingFailurePolicy": "i64",
    "NSDisplayGamut": "i64",
    "NSDocumentChangeType": "i64",
    "NSDraggingContext": "i64",
    "NSDraggingFormation": "i64",
    "NSEnergyFormatterUnit": "i64",
    "NSEventGestureAxis": "i64",
    "NSEventType": "i64",
    "NSExpressionType": "i64",
    "NSFocusRingType": "i64",
    "NSFontAction": "i64",
    "NSFontRenderingMode": "i64",
    "NSFormattingUnitStyle": "i64",
    "NSGestureRecognizerState": "i64",
    "NSGlassEffectViewStyle": "i64",
    "NSGradientType": "i64",
    "NSGrammaticalCase": "i64",
    "NSGrammaticalDefiniteness": "i64",
    "NSGrammaticalDetermination": "i64",
    "NSGrammaticalGender": "i64",
    "NSGrammaticalNumber": "i64",
    "NSGrammaticalPartOfSpeech": "i64",
    "NSGrammaticalPerson": "i64",
    "NSGrammaticalPronounType": "i64",
    "NSGridCellPlacement": "i64",
    "NSGridRowAlignment": "i64",
    "NSHTTPCookieAcceptPolicy": "i64",
    "NSHapticFeedbackPattern": "i64",
    "NSHapticFeedbackPerformanceTime": "i64",
    "NSImageAlignment": "i64",
    "NSImageDynamicRange": "i64",
    "NSImageFrameStyle": "i64",
    "NSImageLayoutDirection": "i64",
    "NSImageLoadStatus": "i64",
    "NSImageScaling": "i64",
    "NSImageSymbolColorRenderingMode": "i64",
    "NSImageSymbolScale": "i64",
    "NSImageSymbolVariableValueMode": "i64",
    "NSInsertionPosition": "i64",
    "NSLayoutAttribute": "i64",
    "NSLayoutConstraintOrientation": "i64",
    "NSLayoutRelation": "i64",
    "NSLengthFormatterUnit": "i64",
    "NSLevelIndicatorPlaceholderVisibility": "i64",
    "NSLevelIndicatorStyle": "i64",
    "NSLineMovementDirection": "i64",
    "NSLineSweepDirection": "i64",
    "NSLocaleLanguageDirection": "i64",
    "NSMassFormatterUnit": "i64",
    "NSMatrixMode": "i64",
    "NSMenuItemBadgeType": "i64",
    "NSMenuItemImageVisibility": "i64",
    "NSMenuPresentationStyle": "i64",
    "NSMenuSelectionMode": "i64",
    "NSOpenGLContextParameter": "i64",
    "NSOperationQueuePriority": "i64",
    "NSPageControllerTransitionStyle": "i64",
    "NSPageLayoutResult": "i64",
    "NSPaperOrientation": "i64",
    "NSPasteboardAccessBehavior": "i64",
    "NSPathStyle": "i64",
    "NSPersonNameComponentsFormatterStyle": "i64",
    "NSPickerTouchBarItemControlRepresentation": "i64",
    "NSPickerTouchBarItemSelectionMode": "i64",
    "NSPointingDeviceType": "i64",
    "NSPopUpArrowPosition": "i64",
    "NSPopoverBehavior": "i64",
    "NSPresentationIntentKind": "i64",
    "NSPressureBehavior": "i64",
    "NSPrintPanelResult": "i64",
    "NSPrintRenderingQuality": "i64",
    "NSPrinterTableStatus": "i64",
    "NSPrintingPageOrder": "i64",
    "NSPrintingPaginationMode": "i64",
    "NSProgressIndicatorStyle": "i64",
    "NSPropertyListFormat": "i64",
    "NSRectAlignment": "i64",
    "NSRectEdge": "i64",
    "NSRelativeDateTimeFormatterStyle": "i64",
    "NSRelativeDateTimeFormatterUnitsStyle": "i64",
    "NSRelativePosition": "i64",
    "NSRequestUserAttentionType": "i64",
    "NSRoundingMode": "i64",
    "NSRuleEditorNestingMode": "i64",
    "NSRuleEditorRowType": "i64",
    "NSRulerOrientation": "i64",
    "NSSaveOperationType": "i64",
    "NSSaveOptions": "i64",
    "NSScrollArrowPosition": "i64",
    "NSScrollElasticity": "i64",
    "NSScrollViewFindBarPosition": "i64",
    "NSScrollerKnobStyle": "i64",
    "NSScrollerPart": "i64",
    "NSScrollerStyle": "i64",
    "NSScrubberAlignment": "i64",
    "NSScrubberMode": "i64",
    "NSSegmentDistribution": "i64",
    "NSSegmentStyle": "i64",
    "NSSegmentSwitchTracking": "i64",
    "NSSegmentedControlRole": "i64",
    "NSSelectionAffinity": "i64",
    "NSSelectionDirection": "i64",
    "NSSelectionGranularity": "i64",
    "NSSharingCollaborationMode": "i64",
    "NSSharingContentScope": "i64",
    "NSSliderType": "i64",
    "NSSpeechBoundary": "i64",
    "NSSplitViewDividerStyle": "i64",
    "NSSplitViewItemBehavior": "i64",
    "NSSplitViewItemCollapseBehavior": "i64",
    "NSSpringLoadingHighlight": "i64",
    "NSStackViewDistribution": "i64",
    "NSStackViewGravity": "i64",
    "NSStreamStatus": "i64",
    "NSStringEncoding": "i64",
    "NSTabPosition": "i64",
    "NSTabState": "i64",
    "NSTabViewBorderType": "i64",
    "NSTabViewControllerTabStyle": "i64",
    "NSTabViewType": "i64",
    "NSTableRowActionEdge": "i64",
    "NSTableViewColumnAutoresizingStyle": "i64",
    "NSTableViewDraggingDestinationFeedbackStyle": "i64",
    "NSTableViewDropOperation": "i64",
    "NSTableViewRowActionStyle": "i64",
    "NSTableViewRowSizeStyle": "i64",
    "NSTableViewSelectionHighlightStyle": "i64",
    "NSTableViewStyle": "i64",
    "NSTextBlockDimension": "i64",
    "NSTextBlockLayer": "i64",
    "NSTextBlockValueType": "i64",
    "NSTextBlockVerticalAlignment": "i64",
    "NSTextCursorAccessoryPlacement": "i64",
    "NSTextFieldBezelStyle": "i64",
    "NSTextFinderAction": "i64",
    "NSTextInputTraitType": "i64",
    "NSTextInsertionIndicatorDisplayMode": "i64",
    "NSTextLayoutFragmentState": "i64",
    "NSTextLayoutManagerSegmentType": "i64",
    "NSTextLayoutOrientation": "i64",
    "NSTextSelectionAffinity": "i64",
    "NSTextSelectionGranularity": "i64",
    "NSTextSelectionMode": "i64",
    "NSTextSelectionNavigationDestination": "i64",
    "NSTextSelectionNavigationDirection": "i64",
    "NSTextSelectionNavigationLayoutOrientation": "i64",
    "NSTextSelectionNavigationWritingDirection": "i64",
    "NSTextTableLayoutAlgorithm": "i64",
    "NSTickMarkPosition": "i64",
    "NSTintProminence": "i64",
    "NSTitlePosition": "i64",
    "NSTitlebarSeparatorStyle": "i64",
    "NSTokenStyle": "i64",
    "NSToolbarDisplayMode": "i64",
    "NSToolbarItemGroupControlRepresentation": "i64",
    "NSToolbarItemGroupRole": "i64",
    "NSToolbarItemGroupSelectionMode": "i64",
    "NSToolbarItemStyle": "i64",
    "NSToolbarSizeMode": "i64",
    "NSTouchType": "i64",
    "NSTypesetterBehavior": "i64",
    "NSURLCacheStoragePolicy": "i64",
    "NSURLCredentialPersistence": "i64",
    "NSURLHandleStatus": "i64",
    "NSURLRequestAttribution": "i64",
    "NSURLRequestCachePolicy": "i64",
    "NSURLRequestNetworkServiceType": "i64",
    "NSURLSessionAuthChallengeDisposition": "i64",
    "NSURLSessionDelayedRequestDisposition": "i64",
    "NSURLSessionResponseDisposition": "i64",
    "NSURLSessionTaskMetricsDomainResolutionProtocol": "i64",
    "NSURLSessionTaskMetricsResourceFetchType": "i64",
    "NSURLSessionTaskState": "i64",
    "NSURLSessionWebSocketCloseCode": "i64",
    "NSURLSessionWebSocketMessageType": "i64",
    "NSUsableScrollerParts": "i64",
    "NSUserInterfaceLayoutDirection": "i64",
    "NSUserInterfaceLayoutOrientation": "i64",
    "NSUserNotificationActivationType": "i64",
    "NSViewExclusiveGestureBehavior": "i64",
    "NSViewLayerContentsPlacement": "i64",
    "NSViewLayerContentsRedrawPolicy": "i64",
    "NSViewLayoutRegionAdaptivityAxis": "i64",
    "NSVisualEffectBlendingMode": "i64",
    "NSVisualEffectMaterial": "i64",
    "NSVisualEffectState": "i64",
    "NSWhoseSubelementIdentifier": "i64",
    "NSWindowAnimationBehavior": "i64",
    "NSWindowBackingLocation": "i64",
    "NSWindowButton": "i64",
    "NSWindowDepth": "i64",
    "NSWindowOrderingMode": "i64",
    "NSWindowSharingType": "i64",
    "NSWindowTabbingMode": "i64",
    "NSWindowTitleVisibility": "i64",
    "NSWindowToolbarStyle": "i64",
    "NSWindowUserTabbingPreference": "i64",
    "NSWorkspaceAuthorizationType": "i64",
    "NSWritingToolsBehavior": "i64",
    "NSWritingToolsCoordinatorContextScope": "i64",
    "NSWritingToolsCoordinatorState": "i64",
    "NSWritingToolsCoordinatorTextAnimation": "i64",
    "NSWritingToolsCoordinatorTextDecoration": "i64",
    "NSWritingToolsCoordinatorTextReplacementReason": "i64",
    "NSWritingToolsCoordinatorTextUpdateReason": "i64",
    "NSXMLDTDNodeKind": "i64",
    "NSXMLDocumentContentKind": "i64",
    "NSXMLNodeKind": "i64",
    "NSXMLParserExternalEntityResolvingPolicy": "i64",
    # u64: UInt64 const-prefix evidence.
    "NSApplicationDelegateReply": "u64",
    "NSBitmapImageFileType": "u64",
    "NSCursorFrameResizePosition": "u64",
    "NSScrollerArrow": "u64",
    # i32: enum_from_i32 / enum_to_i32 evidence.
    "CGRectEdge": "i32",
    "NSEventSubtype": "i32",
    "NSWindowDepth": "i32",
}

OWN_MARKERS = {
    "NsArray", "NsMutableArray", "NsDictionary", "NsMutableDictionary",
    "NsNumber", "NsDate", "NsValue", "NsSet", "NsMutableSet",
    "NsError", "NsCoder", "NsIndexSet", "NsCharacterSet", "NsLocale",
    "NsTimeZone", "NsCalendar", "NsRegularExpression", "NsOrthography",
    "NsLinguisticTagger", "NsMeasurement", "NsItemProvider", "NsMutableString",
    "NsMethodSignature", "NsEnumerator", "NsOrderedCollectionDifference",
    "NsPredicate", "NsCalendarDate", "NsUuid",
    "NsDecimalNumber", "NsNumberFormatter", "NsByteCountFormatter",
    "NsIso8601DateFormatter", "NsDateComponents", "NsJsonSerialization",
    "NsFormatter", "NsDecimalNumberBehaviors", "NsDecimalNumberHandler",
    "NsAttributedString", "NsInputStream",
    "NsBundle", "NsProcessInfo", "NsUserDefaults", "NsFileManager",
    "NsTask", "NsTimer", "NsNotificationCenter", "NsScanner",
    "NsNotification", "NsOperationQueue",
    "NsColor", "NsFont", "NsApplication",
    "NsMutableAttributedString", "NsComparisonPredicate", "NsCompoundPredicate",
    "NsCountedSet", "NsExpression", "NsTextCheckingResult",
    "NsAffineTransform", "NsBezierPath", "NsParagraphStyle",
    "NsMutableParagraphStyle", "NsTextTab", "NsShadow", "NsImage",
    "NsImageRep", "NsBitmapImageRep", "NsPasteboard",
    "NsImageSymbolConfiguration", "NsImageDelegate",
    "NsGraphicsContext", "NsWindow",
}

CLASS_MARKER = {
    "NSString": "objc.NsString",
    "NSMutableString": "NsMutableString",
    "NSArray": "NsArray",
    "NSMutableArray": "NsMutableArray",
    "NSDictionary": "NsDictionary",
    "NSMutableDictionary": "NsMutableDictionary",
    "NSNumber": "NsNumber",
    "NSData": "objc.NsData",
    "NSDate": "NsDate",
    "NSValue": "NsValue",
    "NSSet": "NsSet",
    "NSMutableSet": "NsMutableSet",
    "NSObject": "objc.AnyObj",
    "Object": "objc.AnyObj",
    "AnyObject": "objc.AnyObj",
    "NSURL": "objc.NsUrl",
    "NSError": "NsError",
    "NSCoder": "NsCoder",
    "NSIndexSet": "NsIndexSet",
    "NSCharacterSet": "NsCharacterSet",
    "NSLocale": "NsLocale",
    "NSTimeZone": "NsTimeZone",
    "NSCalendar": "NsCalendar",
    "NSRegularExpression": "NsRegularExpression",
    "NSOrthography": "NsOrthography",
    "NSMeasurement": "NsMeasurement",
    "NSItemProvider": "NsItemProvider",
    "NSLinguisticTagger": "NsLinguisticTagger",
    "NSMethodSignature": "NsMethodSignature",
    "NSEnumerator": "NsEnumerator",
    "NSOrderedCollectionDifference": "NsOrderedCollectionDifference",
    "NSPredicate": "NsPredicate",
    "NSCalendarDate": "NsCalendarDate",
    "NSUUID": "NsUuid",
    "NSJSONSerialization": "NsJsonSerialization",
    "NSDecimalNumber": "NsDecimalNumber",
    "NSNumberFormatter": "NsNumberFormatter",
    "NSByteCountFormatter": "NsByteCountFormatter",
    "NSISO8601DateFormatter": "NsIso8601DateFormatter",
    "NSDateComponents": "NsDateComponents",
    "NSFormatter": "NsFormatter",
    "NSDecimalNumberBehaviors": "NsDecimalNumberBehaviors",
    "NSDecimalNumberHandler": "NsDecimalNumberHandler",
    "NSAttributedString": "NsAttributedString",
    "NSInputStream": "NsInputStream",
    "NSBundle": "NsBundle",
    "NSProcessInfo": "NsProcessInfo",
    "NSUserDefaults": "NsUserDefaults",
    "NSFileManager": "NsFileManager",
    "NSTask": "NsTask",
    "NSTimer": "NsTimer",
    "NSNotificationCenter": "NsNotificationCenter",
    "NSScanner": "NsScanner",
    "NSNotification": "NsNotification",
    "NSOperationQueue": "NsOperationQueue",
    "NSColor": "NsColor",
    "NSFont": "NsFont",
    "NSApplication": "NsApplication",
    "NSAffineTransform": "NsAffineTransform",
    "NSBezierPath": "NsBezierPath",
    "NSParagraphStyle": "NsParagraphStyle",
    "NSMutableParagraphStyle": "NsMutableParagraphStyle",
    "NSTextTab": "NsTextTab",
    "NSShadow": "NsShadow",
    "NSImage": "NsImage",
    "NSImageRep": "NsImageRep",
    "NSBitmapImageRep": "NsBitmapImageRep",
    "NSPasteboard": "NsPasteboard",
    "NSImageSymbolConfiguration": "NsImageSymbolConfiguration",
    "NSImageDelegate": "NsImageDelegate",
    "NSGraphicsContext": "NsGraphicsContext",
    "NSWindow": "NsWindow",
    "NSSecureCoding": "objc.AnyObj",
    "NSCoding": "objc.AnyObj",
    "NSPasteboardReading": "objc.AnyObj",
    "NSPasteboardWriting": "objc.AnyObj",
    "NSItemProviderReading": "objc.AnyObj",
    "NSItemProviderWriting": "objc.AnyObj",
    "NSMutableAttributedString": "NsMutableAttributedString",
    "NSComparisonPredicate": "NsComparisonPredicate",
    "NSCompoundPredicate": "NsCompoundPredicate",
    "NSCountedSet": "NsCountedSet",
    "NSExpression": "NsExpression",
    "NSTextCheckingResult": "NsTextCheckingResult",
}

# --- BULK PROBE (scratch copy only): auto-marker rule ---
# Unknown PascalCase classlike tokens (after stripping a leading "@Module.")
# derive a local empty marker struct: second-letter-lowered acronym prefix
# (NSColor->NsColor, UTType->UtType, CAOpenGLLayer->CaOpenGLLayer, Foo->Foo).
# Delegate/DataSource-suffixed tokens NOT already in CLASS_MARKER (i.e. not
# spec-listed) map to objc.AnyObj instead (see map_type). Non-class helper
# tokens are listed in NONCLASS_TOKENS and stay unmapped (Skip).
NONCLASS_TOKENS = {"NullableObject", "ClassDecl", "MainThreadMarker"}


def derive_marker(cls_name: str) -> str:
    if len(cls_name) >= 2 and cls_name[0].isupper() and cls_name[1].isupper():
        return acronym_fix(cls_name[0] + cls_name[1].lower() + cls_name[2:])
    return acronym_fix(cls_name)


def fit_ident(name: str, limit: int = 120) -> str:
    # BULK PROBE: Blood identifiers are capped at 128 bytes (probed:
    # nscollectionviewdelegateflowlayout_..._at_index_paths is 130 chars).
    # Truncate with an 8-hex md5 suffix to keep names unique/stable; the
    # 120 budget leaves room for "_plain"/"_bridge" suffixes.
    if len(name) <= limit:
        return name
    import hashlib
    return name[: limit - 9] + "_" + hashlib.md5(name.encode()).hexdigest()[:8]


def register_marker(cls_name: str) -> str:
    """Return local marker for cls_name, registering CLASS_MARKER/OWN_MARKERS."""
    if cls_name in CLASS_MARKER:
        return CLASS_MARKER[cls_name]
    mk = derive_marker(cls_name)
    CLASS_MARKER[cls_name] = mk
    OWN_MARKERS.add(mk)
    return mk


# --- bulk census tables (bulk-foundation lane; appkit copy referenced these
# names without defining them — latent NameError, now defined) ---
BULK_ENUM_WIDTH = {
    "NSLinguisticTaggerUnit": "i64",
    "NSAppleEventManagerSuspensionID": "u32",
    "NSDataCompressionAlgorithm": "i64",
    "NSKeyValueChange": "i64",
    "NSKeyValueSetMutationKind": "i64",
    "NSFileManagerResumeSyncBehavior": "i64",
    "NSFileManagerUploadLocalVersionConflictPolicy": "i64",
    "NSPostingStyle": "i64",
    "NSTestComparisonOperation": "i64",
    "NSTimeZoneNameStyle": "i64",
    "NSNotificationSuspensionBehavior": "i64",
}
BULK_CLASS_TOKENS = set()
BULK_ENUM_TOKENS = {}
BULK_PROTOCOL_TOKENS = set()


def auto_marker_name(tok: str) -> str:
    if tok.startswith("NS"):
        name = "Ns" + tok[2:]
    elif tok.startswith("UI"):
        name = "Ui" + tok[2:]
    else:
        name = "Ns" + tok
    name = re.sub(r"[^A-Za-z0-9_]", "_", name)
    return acronym_fix(name)


def marker_of(tok: str) -> str:
    if tok in CLASS_MARKER:
        return CLASS_MARKER[tok]
    if tok in BULK_PROTOCOL_TOKENS:
        return "objc.AnyObj"
    mk = auto_marker_name(tok)
    OWN_MARKERS.add(mk)
    return mk


# --- Phase B mechanical renames (round12-pyrnames lane) ---
# One flag per rename class, flipped in brief order with a full gate
# (regen -> :: audit -> blood check -> full suites) between flips.
# C symbols are ALWAYS derived from the legacy (pre-rename) op/service
# name at the emission sites; these helpers only compute Blood display
# names, so bridge.m/bridge_out.m/subclass_bridge.m/async_bridge.m and
# package.blood ffi.symbols stay byte-identical at every gate.
R5_ON = True  # consts: NS_ word-split prefix (audit D6 python half)
R7_ON = True  # RaiseHeap/RaiseMem -> *Sys; RaiseErrSlot -> RaiseErrorSlot (audit §1.3, D8)
R6_ON = True  # block makers mk_->make_, BlockMkGen->BlockMkSys (audit D10; probe-gated)
R8_ON = True  # trampoline suffix _cb->_callback (audit D8; _plain/_body kept per std usage)
R3_ON = True  # cls_<cls> accessor -> cls (audit D3)
R4_ON = True  # marker acronym title-casing (audit D4)
R1_ON = True  # Gen<Cls> -> <Marker>Sys (audit D2)
R2_ON = True  # strip receiver prefix from service ops (audit D1)

ENC_TYPE = "NsStringEncoding" if R4_ON else "NSStringEncoding"
RAISE_HEAP_SVC = "RaiseHeapSys" if R7_ON else "RaiseHeap"
RAISE_MEM_SVC = "RaiseMemSys" if R7_ON else "RaiseMem"
RAISE_ERR_SLOT = "RaiseErrorSlot" if R7_ON else "RaiseErrSlot"
MAKER_SVC = "BlockMkSys" if R6_ON else "BlockMkGen"
MAKER_ONCE_SVC = "BlockOnceMkSys" if R6_ON else "BlockMkOnceGen"
MAKER_PREFIX = "make_" if R6_ON else "mk_"
MAKER_ONCE_PREFIX = "make_once_" if R6_ON else "mk_once_"

# Audit D4/Phase-B4 word table (longest/most-specific first; CString
# before CG, UUID before ID so neither is half-rewritten).
_ACRONYM_TABLE = [
    ("CString", "CStr"), ("UUID", "Uuid"), ("HTTP", "Http"), ("URL", "Url"),
    ("XML", "Xml"), ("XPC", "Xpc"), ("PICT", "Pict"), ("ATS", "Ats"),
    ("EPS", "Eps"), ("PDF", "Pdf"), ("DTD", "Dtd"), ("JSON", "Json"),
    ("MTL", "Mtl"), ("GL", "Gl"), ("CI", "Ci"), ("ID", "Id"),
    ("UI", "Ui"), ("CG", "Cg"), ("EDR", "Edr"),
    ("MtL", "Mtl"),  # derive_marker lowers the second letter first
]

_RENAME_MAP = {"services": {}, "bridge_services": {}, "spy_services": {},
               "ops": {}, "markers": {}, "consts": {}, "makers": {}}
_RENAME_COLLISIONS = []
_SVC_OP_REGISTRY = {}


def _record(category, old, new):
    if old != new:
        _RENAME_MAP[category].setdefault(old, new)


def acronym_fix(name: str) -> str:
    if not R4_ON:
        return name
    out = name
    for wrong, right in _ACRONYM_TABLE:
        out = out.replace(wrong, right)
    if out != name:
        _record("markers", name, out)
    return out


def svc_stem(cls_name: str) -> str:
    """Marker stem for a class service (<Marker>Sys). Uses the class's
    registered marker stem; classes whose marker is the shared
    objc.AnyObj (NSObject, NSCoding, ...) would all collide as
    AnyObjSys, so they use their class-derived marker stem instead
    (audit example: GenNSCoding -> NsCodingSys)."""
    m = CLASS_MARKER.get(cls_name)
    if m and m.split(".")[-1] != "AnyObj":
        return m.split(".")[-1]
    return derive_marker(cls_name)


def svc_name(cls_name: str) -> str:
    new = f"{svc_stem(cls_name)}Sys" if R1_ON else f"Gen{cls_name}"
    _record("services", f"Gen{cls_name}", new)
    return new


def bridge_svc_name(cls_name: str) -> str:
    new = f"{svc_stem(cls_name)}SysBridge" if R1_ON else f"Gen{cls_name}Bridge"
    _record("bridge_services", f"Gen{cls_name}Bridge", new)
    return new


def spy_svc_name(cls_name: str) -> str:
    new = f"{svc_stem(cls_name)}SysSpy" if R1_ON else f"Gen{cls_name}Spy"
    _record("spy_services", f"Gen{cls_name}Spy", new)
    return new


def cls_op_name(cls_name: str) -> str:
    return "cls" if R3_ON else f"cls_{cls_name.lower()}"


def blood_op_name(recv_cls: str, legacy_opname: str) -> str:
    """Blood display name for a service op from its legacy fitted name."""
    name = legacy_opname
    if R8_ON and name.endswith("_cb"):
        name = name[:-3] + "_callback"
    if R2_ON:
        pfx = recv_cls.lower() + "_"
        if name.startswith(pfx):
            name = name[len(pfx):]
    _RENAME_MAP["ops"].setdefault(recv_cls, {})
    if _RENAME_MAP["ops"][recv_cls].get(legacy_opname, name) != name:
        pass
    _RENAME_MAP["ops"][recv_cls][legacy_opname] = name
    return name


def register_op(svc_key: str, display: str, legacy_opname: str = "") -> str:
    """Register a service-op display name; on collision (post-strip)
    disambiguate deterministically and record the reason. Audit census
    proved 0 collisions in either package, so this is a safeguard."""
    used = _SVC_OP_REGISTRY.setdefault(svc_key, set())
    if display in KEYWORDS:
        # Bare method names that are Blood keywords (class/self from
        # NSObject) need the raw-identifier escape the compiler itself
        # prescribes (`use r#self`). Counted as a rename-with-reason.
        escaped = f"r#{display}"
        _RENAME_COLLISIONS.append({
            "service": svc_key, "legacy_op": legacy_opname,
            "display": display, "renamed": escaped,
            "reason": "bare op name is a Blood keyword; raw-identifier escape",
        })
        display = escaped
    if display not in used:
        used.add(display)
        return display
    n = 2
    new = f"{display}_{n}"
    while new in used:
        n += 1
        new = f"{display}_{n}"
    _RENAME_COLLISIONS.append({
        "service": svc_key, "legacy_op": legacy_opname,
        "display": display, "renamed": new,
        "reason": "bare op name already present in service after prefix strip",
    })
    used.add(new)
    return new


RECORD_TYPES = {"NsRange", "NsEdgeInsets", "objc.CgPoint", "objc.CgSize", "objc.CgRect", "NsOperatingSystemVersion", "NsDirectionalEdgeInsets", "CgAffineTransform", "UiEdgeInsets", "CgVector"}

# QuartzCore C structs by value: ObjC token -> (Blood name, doc, fields).
# CATransform3D (CATransform3D.h) is 16 CGFloat: passed indirectly and
# returned through sret, which Blood's @repr(C) lowering handles (live test
# in bindings/apple/quartzcore). CAFrameRateRange (CAFrameRateRange.h) is three C
# floats; mbt-objc2 spells it as a Double tuple, so spec overrides name it.
# Without this table CATransform3D falls into the auto-marker rule and is
# emitted as an object pointer, which corrupts the call.
RECORD_DEFS = {
    "CATransform3D": ("CaTransform3D", "sixteen f64 lanes, row by row",
                      [(f"m{r}{c}", "f64") for r in range(1, 5) for c in range(1, 5)]),
    "CAFrameRateRange": ("CaFrameRateRange", "three f32 lanes",
                         [("minimum", "f32"), ("maximum", "f32"), ("preferred", "f32")]),
    # Not a C type name: the `float[2]` that getControlPointAtIndex:values:
    # fills. `@ptr [u8]` does not carry writes back; a `mut` record does.
    "float[2]": ("CaControlPoint", "the two floats of a timing function's control point",
                 [("x", "f32"), ("y", "f32")]),
}
RECORD_MARKER = {tok: d[0] for tok, d in RECORD_DEFS.items()}
RECORD_TYPES.update(RECORD_MARKER.values())


def is_init_name(name: str) -> bool:
    """ObjC init family: `init` or `initWith...`, but not `initialVelocity`."""
    return name == "init" or name.startswith("init_")


def import_types(dep: str, dep_spec: dict):
    """Use `dep`'s marker types instead of declaring local copies.

    Blood structs are nominal, so `appkit.CaLayer` and `quartzcore.CaLayer`
    would be unrelated types. Spec key `type_imports` ({package: spec file})
    qualifies every class of the dependency, so both packages share one type.
    """
    for cls_name in dep_spec["classes"]:
        mk = CLASS_MARKER.get(cls_name) or derive_marker(cls_name)
        if "." not in mk:
            CLASS_MARKER[cls_name] = f"{dep}.{mk}"
            OWN_MARKERS.discard(mk)
    for tok in dep_spec["package"].get("records", []):
        RECORD_MARKER[tok] = f"{dep}.{RECORD_DEFS[tok][0]}"
        RECORD_TYPES.add(RECORD_MARKER[tok])

HELPER_PREFIXES = ("from_", "as_", "of_")
HELPER_NAMES = {"adopt", "static_class", "cast", "from_object", "as_object"}
KEYWORDS = {"class", "type", "self", "in", "is", "mut", "move", "where", "fn", "let", "match", "loop", "region"}

SELECTOR_OVERRIDES = {"utf8_string": "UTF8String"}
# Spec key `selectors` ({"Cls::method": selector}): exact selectors the sources
# cannot confirm, e.g. `functionWithControlPoints::::` (unnamed segments).
SPEC_SELECTORS = {}
ACRONYM_FIXES = [("Utf8", "UTF8"), ("Url", "URL"), ("Uuid", "UUID"), ("Json", "JSON"), ("Xml", "XML")]

# --- custom ObjC subclasses (delegate pattern; spec `subclasses`) ---
# Spec schema (JSON):
#   "subclasses": [{
#     "class": "BloodDelegate",            # ObjC class name to register (unique)
#     "superclass": "NSObject",            # resolved via objc_getClass at register time
#     "ivars": [{"name": "_tag", "type": "u64"},
#               {"name": "_label", "type": "id"}],   # types: u64 | id | NSString (8B slots)
#     "methods": [{"selector": "greeting", "params": [], "result": "NSString",
#                  "imp_shape": "nsstring_from_ivar", "ivar": "_label"}, ...]
#   }]
# Param/result spec types: "u64" | "NSString" | "id" | "void" (result only).
# IMP shapes (imp_shape):
#   nsstring_literal          params []          result NSString|id   (+ "literal")
#   nsstring_from_ivar        params []          result NSString|id   (+ "ivar": object slot, non-owning read)
#   return_ivar_u64           params []          result u64           (+ "ivar": u64 slot)
#   store_u64_arg_to_ivar     params [u64]       result void          (+ "ivar": u64 slot)
#   store_object_arg_to_ivar  params [id]        result void          (+ "ivar": object slot, OWNING: retain new, release old)
#   record_object_arg_spy     params [id]        result void          (+ "ivar": object slot, non-owning observation;
#                                                                     + optional "count_ivar": u64 slot incremented)
# Round-5 multi-arg shapes (params cross as Ptr<u8>/u64 words exactly like the
# single-arg shapes; validation pins each shape's contract):
#   nsstring_concat_two_args  params [NSString, NSString] result NSString|id
#                             IMP: GenNSString stringByAppendingString: on both args
#                             (nil arg -> nil result)
#   array_count_plus_u64      params [NSArray, u64]       result u64
#                             IMP: GenNSArray count on the ARRAY ARG + u64 arg
#                             (nil array arg counts 0)
#   ivar_array_count_plus_u64 params [u64]                result u64  (+ "ivar": object slot)
#                             IMP: GenNSArray count on the ivar-stored object + u64 arg
#   nsstring_contents_of_file_or_nil params [NSString]    result NSString|id
#                             D3 fallback (see FINDINGS): pre-checks existence via
#                             GenNSFileManager fileExistsAtPath:, reads via the plain
#                             (non-failing) GenNSString stringWithContentsOfFile: op,
#                             records a spy error flag/count, returns @"" on any miss
#                             (nil returns through Id-returning ops trap, probed).
#                             Calling a fails{} raise wrapper from an IMP is refused
#                             (see FINDINGS.md probe evidence).
# Subclass-level flag: "emit_dealloc": true emits a dealloc IMP that releases every
# owning ivar (store_object_arg_to_ivar targets), bumps the spy dealloc counter,
# and chains to the superclass -dealloc via a subclass_bridge.m objc_msgSendSuper
# helper. Selector "dealloc" is reserved when the flag is set (or always: shapes
# cannot express a sane manual dealloc).
# Anything else (class methods, protocols, struct/float/block args) is a hard
# spec error (ValueError) — never silently dropped. See FINDINGS.md.
SUBCLASS_PARAM_TYPES = {  # spec type -> (Blood type, @encode)
    "u64": ("u64", "Q"),
    "NSString": ("objc.Id<objc.NsString>", "@"),
    "id": ("objc.Id<objc.AnyObj>", "@"),
    # Foundation-local marker (CLASS_MARKER["NSArray"] == "NsArray"); shapes using
    # it require NSArray in spec classes (GenNSArray service), enforced in validation.
    "NSArray": ("objc.Id<NsArray>", "@"),
}
SUBCLASS_RESULT_TYPES = {  # spec type -> (Blood type or None for void, @encode)
    "void": (None, "v"),
    "u64": ("u64", "Q"),
    "NSString": ("objc.Id<objc.NsString>", "@"),
    "id": ("objc.Id<objc.AnyObj>", "@"),
}
SUBCLASS_IVAR_TYPES = {  # spec type -> (Blood @encode const, size, align); all slots are one word
    "u64": ("objc.ENC_U64", 8, 8),
    "NSString": ("objc.ENC_ID", 8, 8),
    "id": ("objc.ENC_ID", 8, 8),
}
SUBCLASS_SHAPES = {
    "nsstring_literal", "nsstring_from_ivar", "return_ivar_u64",
    "store_u64_arg_to_ivar", "store_object_arg_to_ivar", "record_object_arg_spy",
    "nsstring_concat_two_args", "array_count_plus_u64",
    "ivar_array_count_plus_u64", "nsstring_contents_of_file_or_nil",
}
SUBCLASS_METHOD_KEYS = {"selector", "params", "result", "imp_shape", "ivar", "count_ivar", "literal"}


def selector_to_snake(selector: str) -> str:
    """`timerFired:` -> `timer_fired`; `setTag:` -> `set_tag`; `greeting` -> `greeting`;
    `joinedWith:with:` -> `joined_with_with` (interior colons become separators)."""
    base = selector.rstrip(":")
    snake = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", base)
    snake = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", snake)
    return snake.lower().replace(":", "_")


def validate_subclass_spec(sub, known_classes, where="subclasses"):
    """Raise ValueError on any schema/shape violation (hard error, never a silent skip)."""
    def err(msg):
        raise ValueError(f"{where}: {msg}")
    if not isinstance(sub, dict):
        err(f"entry must be an object, got {type(sub).__name__}")
    extra = set(sub) - {"class", "superclass", "ivars", "methods", "emit_dealloc", "protocols"}
    if extra:
        err(f"unknown keys {sorted(extra)} (allowed: class, superclass, ivars, methods, emit_dealloc, protocols)")
    emit_dealloc = sub.get("emit_dealloc", False)
    if not isinstance(emit_dealloc, bool):
        err(f"emit_dealloc must be a bool, got {emit_dealloc!r}")
    if emit_dealloc and "NSObject" not in known_classes:
        err(f"emit_dealloc needs GenNSObject (spec classes must include NSObject)")
    cls_name = sub.get("class")
    if not isinstance(cls_name, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", cls_name or ""):
        err(f"class must be an identifier, got {cls_name!r}")
    if cls_name in known_classes:
        err(f"class {cls_name!r} is already in spec classes (subclass must be a new class)")
    superclass = sub.get("superclass")
    if not isinstance(superclass, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", superclass or ""):
        err(f"{cls_name}: superclass must be an identifier, got {superclass!r}")
    protocols = sub.get("protocols", []) or []
    if not isinstance(protocols, list) or any(not isinstance(x, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", x or "") for x in protocols):
        err(f"{cls_name}: protocols must be a list of identifiers, got {protocols!r}")
    if len(set(protocols)) != len(protocols):
        err(f"{cls_name}: duplicate protocols {protocols!r}")
    ivars = {}
    for iv in sub.get("ivars", []):
        if not isinstance(iv, dict) or set(iv) - {"name", "type"}:
            err(f"{cls_name}: ivar entries must be {{\"name\", \"type\"}} objects, got {iv!r}")
        nm, ty = iv.get("name"), iv.get("type")
        if not isinstance(nm, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", nm or "") or nm in KEYWORDS:
            err(f"{cls_name}: bad ivar name {nm!r}")
        if nm in ivars:
            err(f"{cls_name}: duplicate ivar {nm!r}")
        if ty not in SUBCLASS_IVAR_TYPES:
            err(f"{cls_name}: ivar {nm!r} type {ty!r} not in {sorted(SUBCLASS_IVAR_TYPES)}")
        ivars[nm] = ty
    methods = sub.get("methods")
    if not isinstance(methods, list) or not methods:
        err(f"{cls_name}: methods must be a non-empty list")
    seen_sel, seen_slug = set(), set()
    for m in methods:
        if not isinstance(m, dict):
            err(f"{cls_name}: method entries must be objects, got {m!r}")
        extra_m = set(m) - SUBCLASS_METHOD_KEYS
        if extra_m:
            err(f"{cls_name}: method {m.get('selector')!r} has unknown keys {sorted(extra_m)}")
        sel = m.get("selector")
        if not isinstance(sel, str) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9]*(:[A-Za-z][A-Za-z0-9]*)*:?", sel or "") or "::" in sel:
            err(f"{cls_name}: bad selector {sel!r} (verbatim only; empty segments / '::' rejected)")
        if sel in seen_sel:
            err(f"{cls_name}: duplicate selector {sel!r}")
        seen_sel.add(sel)
        if sel == "dealloc":
            err(f"{cls_name}: selector 'dealloc' is reserved (set emit_dealloc: true for the emitted dealloc IMP)")
        slug = selector_to_snake(sel)
        if slug in seen_slug:
            err(f"{cls_name}: selectors collide after snake-casing ({sel!r} -> {slug!r})")
        seen_slug.add(slug)
        params = m.get("params", [])
        if not isinstance(params, list):
            err(f"{cls_name} {sel}: params must be a list")
        n_colons = sel.count(":")
        if n_colons != len(params):
            err(f"{cls_name} {sel}: selector colon count {n_colons} != params {len(params)}")
        for p in params:
            if not isinstance(p, dict) or set(p) - {"name", "type"}:
                err(f"{cls_name} {sel}: param entries must be {{\"name\", \"type\"}} objects, got {p!r}")
            pn, pt = p.get("name"), p.get("type")
            if not isinstance(pn, str) or not re.fullmatch(r"[a-z_][A-Za-z0-9_]*", pn or "") or pn in KEYWORDS:
                err(f"{cls_name} {sel}: bad param name {pn!r}")
            if pt not in SUBCLASS_PARAM_TYPES:
                err(f"{cls_name} {sel}: param {pn!r} type {pt!r} not in {sorted(SUBCLASS_PARAM_TYPES)}")
        result = m.get("result")
        if result not in SUBCLASS_RESULT_TYPES:
            err(f"{cls_name} {sel}: result {result!r} not in {sorted(SUBCLASS_RESULT_TYPES)}")
        shape = m.get("imp_shape")
        if shape not in SUBCLASS_SHAPES:
            err(f"{cls_name} {sel}: imp_shape {shape!r} not supported (supported: {sorted(SUBCLASS_SHAPES)})")
        def need_ivar(key="ivar"):
            nm = m.get(key)
            if nm not in ivars:
                err(f"{cls_name} {sel}: {key} {nm!r} is not a declared ivar of {cls_name}")
            return ivars[nm]
        ptypes = [p["type"] for p in params]
        if shape == "nsstring_literal":
            if params or result not in ("NSString", "id"):
                err(f"{cls_name} {sel}: nsstring_literal requires params [] and result NSString|id")
            lit = m.get("literal")
            if not isinstance(lit, str) or not lit or any(c in lit for c in '"\\\n\r\x00'):
                err(f"{cls_name} {sel}: literal must be a non-empty string without quote/backslash/newline/NUL")
        elif shape == "nsstring_from_ivar":
            if params or result not in ("NSString", "id"):
                err(f"{cls_name} {sel}: nsstring_from_ivar requires params [] and result NSString|id")
            if need_ivar() not in ("id", "NSString"):
                err(f"{cls_name} {sel}: nsstring_from_ivar ivar must be object-typed")
        elif shape == "return_ivar_u64":
            if params or result != "u64":
                err(f"{cls_name} {sel}: return_ivar_u64 requires params [] and result u64")
            if need_ivar() != "u64":
                err(f"{cls_name} {sel}: return_ivar_u64 ivar must be u64")
        elif shape == "store_u64_arg_to_ivar":
            if ptypes != ["u64"] or result != "void":
                err(f"{cls_name} {sel}: store_u64_arg_to_ivar requires params [u64] and result void")
            if need_ivar() != "u64":
                err(f"{cls_name} {sel}: store_u64_arg_to_ivar ivar must be u64")
        elif shape == "store_object_arg_to_ivar":
            if "NSObject" not in known_classes:
                err(f"{cls_name} {sel}: store_object_arg_to_ivar needs GenNSObject (spec classes must include NSObject)")
            if len(ptypes) != 1 or ptypes[0] not in ("id", "NSString", "NSArray") or result != "void":
                err(f"{cls_name} {sel}: store_object_arg_to_ivar requires params [id|NSString|NSArray] and result void")
            if need_ivar() not in ("id", "NSString"):
                err(f"{cls_name} {sel}: store_object_arg_to_ivar ivar must be object-typed")
        elif shape == "record_object_arg_spy":
            if len(ptypes) != 1 or ptypes[0] not in ("id", "NSString") or result != "void":
                err(f"{cls_name} {sel}: record_object_arg_spy requires params [id|NSString] and result void")
            if need_ivar() not in ("id", "NSString"):
                err(f"{cls_name} {sel}: record_object_arg_spy ivar must be object-typed (non-owning slot)")
            if "count_ivar" in m and need_ivar("count_ivar") != "u64":
                err(f"{cls_name} {sel}: count_ivar must be u64")
        elif shape == "nsstring_concat_two_args":
            if "NSString" not in known_classes:
                err(f"{cls_name} {sel}: nsstring_concat_two_args needs GenNSString (spec classes must include NSString)")
            if ptypes != ["NSString", "NSString"] or result not in ("NSString", "id"):
                err(f"{cls_name} {sel}: nsstring_concat_two_args requires params [NSString, NSString] and result NSString|id")
        elif shape == "array_count_plus_u64":
            if "NSArray" not in known_classes:
                err(f"{cls_name} {sel}: array_count_plus_u64 needs GenNSArray (spec classes must include NSArray)")
            if ptypes != ["NSArray", "u64"] or result != "u64":
                err(f"{cls_name} {sel}: array_count_plus_u64 requires params [NSArray, u64] and result u64")
        elif shape == "ivar_array_count_plus_u64":
            if "NSArray" not in known_classes:
                err(f"{cls_name} {sel}: ivar_array_count_plus_u64 needs GenNSArray (spec classes must include NSArray)")
            if ptypes != ["u64"] or result != "u64":
                err(f"{cls_name} {sel}: ivar_array_count_plus_u64 requires params [u64] and result u64")
            if need_ivar() not in ("id", "NSString"):
                err(f"{cls_name} {sel}: ivar_array_count_plus_u64 ivar must be object-typed")
        elif shape == "nsstring_contents_of_file_or_nil":
            if "NSString" not in known_classes or "NSFileManager" not in known_classes:
                err(f"{cls_name} {sel}: nsstring_contents_of_file_or_nil needs GenNSString + GenNSFileManager (spec classes must include NSString and NSFileManager)")
            if ptypes != ["NSString"] or result not in ("NSString", "id"):
                err(f"{cls_name} {sel}: nsstring_contents_of_file_or_nil requires params [NSString] and result NSString|id")


def subclass_ivar_helper_name(lower_cls: str, ivar_name: str) -> str:
    return f"{lower_cls}_{ivar_name.lstrip('_')}_ivar"


class Skip(Exception):
    def __init__(self, reason):
        self.reason = reason


def snake_to_camel(snake: str) -> str:
    if snake in SELECTOR_OVERRIDES:
        return SELECTOR_OVERRIDES[snake]
    parts = snake.split("_")
    camel = parts[0] + "".join(p[:1].upper() + p[1:] for p in parts[1:])
    for wrong, right in ACRONYM_FIXES:
        camel = camel.replace(wrong, right)
    if camel.startswith("utf8"):
        camel = "UTF8" + camel[4:]
    if camel.startswith("uuid"):
        camel = "UUID" + camel[4:]
    return camel


def split_top(s: str):
    out, depth, cur, prev = [], 0, "", ""
    for ch in s:
        if ch in "<[(":
            depth += 1
        elif ch in ">])" and not (ch == ">" and prev == "-"):
            depth -= 1
        prev = ch
        if ch == "," and depth == 0:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur)
    return [x.strip() for x in out if x.strip()]


def parse_file(text: str, classes):
    pat = re.compile(
        r"pub fn(?:\[([^\]]*)\])?\s+(?:\w+::)?(" + "|".join(classes) + r")::(\w+)\("
    )
    results = []
    prev_start = 0
    for m in pat.finditer(text):
        bound_raw, cls, name = m.group(1), m.group(2), m.group(3)
        bounds = {}
        bound = None
        if bound_raw:
            for mm in re.finditer(r"(S\d*)\s*:\s*(To\w+)", bound_raw):
                bounds[mm.group(1)] = mm.group(2)
            bound = bounds.get("S")
        i = m.end() - 1
        depth, j = 0, i
        while j < len(text):
            c = text[j]
            if c == "(":
                depth += 1
            elif c == ")":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        params_raw = text[i + 1:j]
        tail_start = j + 1
        brace = text.index("{", tail_start)
        tail = text[tail_start:brace].strip()
        raises = "raise" in tail
        ret = None
        if "->" in tail:
            ret = tail.split("->", 1)[1].strip()
            if " raise " in ret:
                ret = ret.split(" raise ")[0].strip()
        params = []
        for chunk in split_top(params_raw):
            cname, _, ctype = chunk.partition(":")
            params.append((cname.strip().rstrip("~?"), ctype.strip()))
        # Segment windows (system-lane fix, integrated): pack extern
        # DECLARATIONS sit *before* the pub fn that calls them, so this
        # method's own externs live in the preceding region (previous
        # method's closing brace .. this pub fn), while the forward window
        # (this body .. next pub fn) captures the NEXT method's decls.
        # segment = preceding + body: selector_of's call-site linkage
        # (called_fns post-pass) still strips decls before matching calls.
        body_end = text.find("\n}\n", brace)
        body_end = body_end + 2 if body_end > 0 else brace + 8000
        body_text = text[brace:body_end]
        # ROUND4: MoonBit `raise CocoaError` conflates two sources: (1) a
        # stripped `NSError **` out (msg_send*_error / check_nserror / stash,
        # selector carries a trailing `error:` segment) and (2) an OS-
        # availability gate (@Objc2Runtime.require_os) on an ordinary send
        # (selector colon-count == margs). Routing (2) into the raise
        # trampoline always failed selector confirmation (expected=margs+1).
        # Census: 119 Foundation + 890 AppKit methods are (2)-only. Demote
        # (2)-only raises to plain ops; keep (1) — incl. require_os AND
        # error markers together, pack bodies, and *_raw forwarding forms —
        # on the guarded-trampoline path unchanged.
        if raises and "require_os" in body_text:
            _err_marker = (
                "check_nserror" in body_text
                or "stash_nserror" in body_text
                or re.search(r"msg_send\w*_error\w*\(", body_text)
                or re.search(r"::\w+_raw\(", body_text)
                or (re.search(r'sel_register\(\s*b"([^"]*)"', body_text) or [None, ""])[1].endswith("error:")
            )
            if not _err_marker:
                raises = False
        prev_close = text.rfind("\n}\n", 0, m.start())
        if prev_close >= 0:
            preceding = text[prev_close + 2:m.start()]
        else:
            preceding = text[max(0, m.start() - 20000):m.start()]
        segment = preceding + body_text
        bwd_pack_fns = re.findall(r'extern "C" fn (\w+)', preceding)
        body_selector = None
        msel = re.search(r'sel_register\(\s*b"([^"]*)"', body_text)
        if msel:
            body_selector = msel.group(1)
        extern_syms = [sym for _n, sym in re.findall(
            r'extern "C" fn (\w+)\s*\((?:[^()]|\([^()]*\))*\)\s*(?:->\s*\S+)?\s*=\s*"([^"]+)"', preceding)]
        results.append({
            "cls": cls, "name": name, "bound": bound, "bounds": bounds,
            "params": params, "ret": ret or "Unit", "raises": raises,
            "body_selector": body_selector, "segment": segment,
            "extern_syms": extern_syms, "bwd_pack_fns": bwd_pack_fns,
            "called_fns": [], "called_syms": [], "sibling_selector": None,
        })
    # Post-pass: link each wrapper to the pack fns it actually CALLS.
    # The call site in the body is the honest decl->wrapper link (proximity
    # alone is not trusted). Extern declarations are stripped from the
    # segment first, because the NEXT method's pack decl also sits inside
    # this segment and must not count as a call. Also resolve high-level
    # forms that forward to a `*_raw` sibling: the sibling's own body
    # sel_register literal is the selector source for the high-level form
    # (same receiver, same selector; colon-validated in selector_of).
    extern_map = {}
    for fnname, sym in re.findall(
            r'extern "C" fn (\w+)\s*\((?:[^()]|\([^()]*\))*\)\s*(?:->\s*\S+)?\s*=\s*"([^"]+)"', text):
        extern_map.setdefault(fnname, sym)
    by_key = {(e["cls"], e["name"]): e for e in results}
    for e in results:
        seg = re.sub(
            r'extern "C" fn \w+\s*\((?:[^()]|\([^()]*\))*\)\s*(?:->\s*\S+)?\s*=\s*"[^"]*"',
            "", e["segment"])
        e["called_fns"] = list(dict.fromkeys(
            fn for fn in re.findall(r"\b([a-z][\w]*)\s*\(", seg) if fn in extern_map))
        e["called_syms"] = [extern_map[fn] for fn in e["called_fns"]]
        sib = re.search(r"\b([A-Z]\w*)::(\w+_raw)\s*\(", e["segment"])
        if sib:
            raw_e = by_key.get((sib.group(1), sib.group(2)))
            if raw_e is not None:
                e["sibling_selector"] = raw_e.get("body_selector")
                e["sibling_entry"] = raw_e
    return results


def pack_name_selector(fnname: str, cls: str, nseg: int):
    """Selector encoded in one pack fn name, or None.
    Names look like `nsstring_getLineStart_end_contentsEnd_forRange_` or
    `nsstring_rangeOfString_options__pack`: strip class prefix + pack suffix,
    split remainder on '_', require segment count == nseg."""
    n = fnname
    for suf in ("__pack", "_pack"):
        if n.endswith(suf):
            n = n[: -len(suf)]
            break
    if n.endswith("_"):
        n = n[:-1]
    prefix = cls.lower() + "_"
    if not n.startswith(prefix):
        return None
    segs = n[len(prefix):].split("_")
    if len(segs) == nseg and all(segs):
        return ":".join(segs) + ":"
    return None


def pack_selector(segment: str, cls: str, nargs: int):
    """Extract selector from a generated pack extern name in the segment."""
    for fnname in re.findall(r'extern "C" fn (\w+)', segment):
        sel = pack_name_selector(fnname, cls, nargs)
        if sel:
            return sel
    return None


def reconstruct_selector(snake_name: str, argnames) -> str:
    base = snake_name
    segs = []
    ok = True
    for a in reversed(argnames):
        suffix = "_" + a
        if base.endswith(suffix) and len(base) > len(suffix):
            segs.insert(0, a)
            base = base[: -len(suffix)]
        else:
            ok = False
            break
    if not ok or not segs:
        return snake_to_camel(snake_name) + (":" * len(argnames))
    sel = snake_to_camel(base)
    for i, seg in enumerate(segs):
        c = snake_to_camel(seg)
        sel += (c[:1].upper() + c[1:] if i == 0 else c) + ":"
    return sel


def build_mlink(mbt_path: str):
    """Map .m pack function names (objc2_...) to OBJC2_SEL selector literals."""
    mpath = mbt_path[:-len(".mbt")] + ".m" if mbt_path.endswith(".mbt") else mbt_path + ".m"
    if not os.path.exists(mpath):
        return {}
    text = open(mpath).read()
    fnames = [(m.start(), m.group(1)) for m in re.finditer(r"\b(objc2_\w+)\s*\(", text)]
    out = {}
    for m in re.finditer(r'OBJC2_SEL\("([^"]+)"', text):
        cands = [n for pos, n in fnames if pos < m.start() and m.start() - pos < 1500]
        if cands:
            out.setdefault(cands[-1], m.group(1))
    return out


def _c_balanced(s, i):
    """(inner, end) for the parenthesised group starting at s[i] == '('."""
    depth, instr, esc, j = 0, False, False, i
    while j < len(s):
        c = s[j]
        if instr:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                instr = False
        elif c == '"':
            instr = True
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1
    return s[i + 1:], len(s)


def _c_brace_body(s, i):
    """(inner, end) for the brace block starting at s[i] == '{'."""
    depth, instr, esc, line_c, blk_c, j = 0, False, False, False, False, i
    while j < len(s):
        c = s[j]
        n = s[j + 1] if j + 1 < len(s) else ""
        if line_c:
            if c == "\n":
                line_c = False
        elif blk_c:
            if c == "*" and n == "/":
                blk_c = False
                j += 1
        elif instr:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                instr = False
        elif c == "/" and n == "/":
            line_c = True
            j += 1
        elif c == "/" and n == "*":
            blk_c = True
            j += 1
        elif c == '"':
            instr = True
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1
    return s[i + 1:], len(s)


def _c_strip_expr(e):
    """Strip outer casts and objc2_unwrap[_init] wrappers from a C expr."""
    e = e.strip()
    for _ in range(12):
        e = e.strip()
        m = re.match(r"objc2_unwrap(?:_init)?\(", e)
        if m:
            inner, after = _c_balanced(e, m.end() - 1)
            if e[after:].strip() == "":
                e = inner
                continue
            break
        m = re.match(r"\(([^()]*)\)\s*(.*)$", e, re.S)
        if m and m.group(2).strip():
            e = m.group(2)
            continue
        break
    return e.strip()


def _c_root_ident(e):
    m = re.match(r"^\(?\s*([A-Za-z_]\w*)", e)
    return m.group(1) if m else None


def build_pack_index(mbt_path):
    """Parse mbt-objc2 .m pack bodies into per-symbol selector-arg slots.

    A pack fn's signature lists only explicit params (record params
    splatted into scalar fields; object-Out params as `void *` storage);
    tuple-lane out-pointers do NOT appear there — they are zero-initialised
    locals inside the body. The ground truth for placement is the body's
    `objc_msgSend` argument list (after receiver/SEL), cross-checked
    against the `Send` typedef arity and the `OBJC2_SEL` literal.
    Classification per segment arg:
      - `&out_slot_N` (local from a pack param) -> object-Out param slot
      - local fed by `objc2_set_lane_*` / `objc2_stash_out_id` -> tuple lane
      - `&slot` fed to `objc2_stash_nserror*` -> raise error slot
      - pack-param-derived ident (incl. splat-assembled struct locals,
        which resolve through field assignments) -> explicit param slot
    Returns {symbol: {"selector", "send_n", "slots", "nsends"}} with
    slots=None unless the body has exactly one objc_msgSend call.
    """
    mpath = mbt_path[:-len(".mbt")] + ".m" if mbt_path.endswith(".mbt") else mbt_path + ".m"
    if not os.path.exists(mpath):
        return {}
    text = open(mpath).read()
    out = {}
    for m in re.finditer(r"\b(objc2_\w+)\s*\(", text):
        sym = m.group(1)
        if sym in out:
            continue
        sig, after = _c_balanced(text, m.end() - 1)
        if not re.match(r"\s*\{", text[after:after + 40]):
            continue
        brace = text.index("{", after)
        body, _end = _c_brace_body(text, brace)
        pnames = []
        for chunk in split_top(sig):
            mm = re.search(r"(\w+)\s*$", chunk)
            if mm:
                pnames.append(mm.group(1))
        assign = {}
        for am in re.finditer(r"(?<![\w.])([A-Za-z_]\w*)(?:\.\w+)?\s*=(?!=)\s*([^;]+);", body):
            assign.setdefault(am.group(1), set()).update(
                re.findall(r"\b([A-Za-z_]\w*)\b", am.group(2)))
        derived = {}
        changed = True
        while changed:
            changed = False
            for k, refs in assign.items():
                srcs = set()
                for r in refs:
                    if r in pnames:
                        srcs.add(r)
                    elif r in derived:
                        srcs |= derived[r]
                if srcs and not srcs <= derived.get(k, set()):
                    derived.setdefault(k, set()).update(srcs)
                    changed = True
        lane_map = {}
        for lm in re.finditer(r"objc2_set_lane_\w+\(", body):
            inner, _a = _c_balanced(body, lm.end() - 1)
            parts = split_top(inner)
            if len(parts) >= 2 and parts[0].isdigit():
                for ident in re.findall(r"\b([A-Za-z_]\w*)\b", parts[1]):
                    if ident not in pnames:
                        lane_map.setdefault(ident, set()).add(int(parts[0]))
        stash_map = {}
        for sm in re.finditer(r"objc2_stash_out_id\(\s*(\d+)\s*,\s*(\w+)", body):
            stash_map[sm.group(2)] = int(sm.group(1))
        err_locals = set()
        for em in re.finditer(r"objc2_stash_nserror[^(]*\(", body):
            inner, _a = _c_balanced(body, em.end() - 1)
            err_locals |= set(re.findall(r"\b(slot\w*)\b", inner))
        selm = re.search(r'OBJC2_SEL\("([^"]+)"', body)
        # Send typedef (ret + arg C types): the .m shim's cast is the ground
        # truth for the ObjC ABI width (float vs double) of a pack send —
        # the MoonBit wrapper signature widens float to Double (see
        # apply_float_abi_evidence). Captured for that evidence pass.
        sendm = re.search(r"typedef\s+(.+?)\s*\(\*Send\)\(([^()]*)\)\s*;", body, re.S)
        send_ret = " ".join(sendm.group(1).split()) if sendm else None
        send_args = [a.strip() for a in split_top(sendm.group(2))] if sendm else None
        sends = []
        for sm2 in re.finditer(r"objc_msgSend\)\(", body):
            inner, _a = _c_balanced(body, sm2.end() - 1)
            sends.append(split_top(inner))
        slots = None
        if len(sends) == 1:
            slots = []
            for a in sends[0][2:]:
                s = _c_strip_expr(a)
                if s.startswith("&"):
                    ident = _c_root_ident(s[1:])
                    if ident and ident.startswith("out_slot_"):
                        kind = "out_slot"
                    elif ident in err_locals:
                        kind = "error"
                    elif ident in lane_map or ident in stash_map:
                        kind = "tuple_local"
                    else:
                        kind = "unknown"
                    slots.append({"kind": kind, "ident": ident,
                                  "lanes": sorted(lane_map.get(ident, [])),
                                  "stash": stash_map.get(ident)})
                else:
                    ident = _c_root_ident(s)
                    kind = "ptr_arg" if ident and (ident in pnames or ident in derived) else "unknown"
                    slots.append({"kind": kind, "ident": ident, "lanes": [], "stash": None})
        out[sym] = {"selector": selm.group(1) if selm else None,
                    "send_n": len(send_args) if send_args else None,
                    "send_ret": send_ret, "send_args": send_args,
                    "slots": slots, "nsends": len(sends)}
    return out


def _f32_token_rewrite(tok):
    """MoonBit token Double/Ref[Double] -> Float/Ref[Float], else None.

    Preserves a trailing '?' and any ' = default' suffix. Only ever
    narrows Double to Float; Float tokens already map to f32 via SCALARS.
    """
    core, eq, rest = tok.partition(" = ")
    opt = ""
    c = core.strip()
    if c.endswith("?"):
        opt, c = "?", c[:-1].strip()
    if c == "Double":
        new = "Float" + opt
    elif c == "Ref[Double]":
        new = "Ref[Float]" + opt
    else:
        return None
    return new + (eq + rest if eq else "")


def _msg_send_shape(helper):
    """msg_send helper name -> [ret_kind, arg_kinds...] (error lane dropped)."""
    rest = helper[len("msg_send"):]
    if rest.startswith("_"):
        rest = rest[1:]
    if rest.endswith("_class"):
        rest = rest[: -len("_class")]
    toks = rest.split("_") if rest else []
    if toks and toks[-1] == "error":
        toks = toks[:-1]  # synthetic NSError** slot, not a MoonBit param
    return toks


def apply_float_abi_evidence(parsed, pack_index):
    """Rewrite Double tokens to Float where the ObjC ABI is really `float`.

    Root cause (round13 floatfix): mbt-objc2's MoonBit facades widen
    ObjC `float` to MoonBit `Double` — the C runtime shim casts the
    float send result to double (`(double)((float (*)(id,SEL))objc_msgSend)`
    in Objc2Runtime/runtime.m) and pack shims take/return double while
    casting to float at the send. The Blood generator sees only the
    widened Double signature and emitted direct @objc ops typed f64:
    a float return read as double is denormal garbage (1000.0f bits
    0x447A0000 -> 5.676e-315), and f64 params pass doubles where the
    callee reads float. MoonBit `Float` itself already maps to f32
    (SCALARS); the bug is that almost no facade uses Float — the true
    width lives in the body evidence:

      (a) the @Objc2Runtime.msg_send*_f32* helper a body actually calls
          (helper return/arg kinds align 1:1 with signature params when
          the counts match — only then is the rewrite applied);
      (b) the pack shim's `Send` typedef in the generated .m
          (build_pack_index send_ret/send_args; applied only for
          single-send packs whose send-arg count minus receiver/SEL
          equals the MoonBit param count, ret independently);
      (c) a Ref[Double] param backed by ref_f32_buf (float* out slot,
          e.g. NSScanner scanFloat:).

    The rewrite edits the parsed MoonBit tokens (Double->Float) so
    every downstream path (direct ops, raise trampolines, pack
    bridges, subclass/async ret mapping) picks up f32 through the
    existing SCALARS/bridge type tables. Returns a Counter of
    rewrites by (shape, source).
    """
    stats = Counter()
    for e in parsed:
        seg = e.get("segment", "")
        params = e["params"]
        is_class = not params or params[0][0] != "self"
        nmargs = len(params) if is_class else len(params) - 1

        def pidx(mi):
            return mi if is_class else mi + 1

        def rewrite_ret(src):
            new = _f32_token_rewrite(e["ret"])
            if new and new != e["ret"]:
                e["ret"] = new
                stats[f"ret:{src}"] += 1
                return True
            return False

        def rewrite_param(mi, src):
            pi = pidx(mi)
            if pi >= len(params):
                return False
            pname, ptype = params[pi]
            new = _f32_token_rewrite(ptype)
            if new and new != ptype:
                params[pi] = (pname, new)
                stats[f"param:{src}"] += 1
                return True
            return False

        # (a) msg_send_* helpers actually called in the body.
        for helper in re.findall(r"@Objc2Runtime\.(msg_send[\w]*)\(", seg):
            toks = _msg_send_shape(helper)
            if not toks:
                continue
            if toks[0] == "f32":
                rewrite_ret("msg_send")
            argks = toks[1:]
            if len(argks) == nmargs:
                for mi, ak in enumerate(argks):
                    if ak == "f32":
                        rewrite_param(mi, "msg_send")
        # (b) pack shim Send typedef in the generated .m.
        for sym in e.get("called_syms") or []:
            pi_pack = pack_index.get(sym) if pack_index else None
            if not pi_pack or pi_pack.get("slots") is None or pi_pack.get("nsends") != 1:
                continue
            if pi_pack.get("send_ret") == "float":
                rewrite_ret("pack")
            sargs = pi_pack.get("send_args")
            if sargs and len(sargs) - 2 == nmargs:
                for mi, sa in enumerate(sargs[2:]):
                    if sa == "float":
                        rewrite_param(mi, "pack")
        # (c) Ref[T] param backed by an f32 buffer (float* out slot).
        for mi in range(nmargs):
            pi = pidx(mi)
            if pi >= len(params):
                continue
            pname, ptype = params[pi]
            if ptype.strip().startswith("Ref[") and re.search(
                    rf"ref_f32_buf\(\s*{re.escape(pname)}\s*\)", seg):
                rewrite_param(mi, "ref_f32")
    return stats


def selector_of(e, mlink=None, extra=0):
    params = e["params"]
    is_class = not params or params[0][0] != "self"
    margs = params if is_class else params[1:]
    # ArrayView params surface as pointer params plus ONE trailing `count:`
    # colon (k arrays -> k pointers + 1 count, e.g.
    # `dictionaryWithObjects:forKeys:count:`), hence +1, not +k.
    n_av = sum(1 for _, t in margs if t.startswith("ArrayView["))
    # `extra` counts hidden trailing out-pointer ObjC args (tuple lanes beyond
    # lane 0, synthesized by pack bridges); raise methods add the error slot.
    expected = len(margs) + (1 if n_av else 0) + (1 if e.get("raises") else 0) + extra
    exact = SPEC_SELECTORS.get(f"{e['cls']}::{e['name']}")
    if exact:
        return exact, is_class, margs
    cands = []
    if e.get("body_selector"):
        cands.append(e["body_selector"])
    # nonnull_object/nonnull_result second-arg literals embed the exact
    # selector as "Cls::sel:..." in pack-based bodies (no sel_register):
    for lit in re.findall(r'"' + re.escape(e["cls"]) + r'::([^"]+)"', e.get("segment", "")):
        if "::" not in lit:
            cands.append(lit)
    # Pack fns actually called in the body (decl may precede the wrapper).
    # Their .m OBJC2_SEL literal and their name-encoded selector are two
    # independent sources for the SAME fn: if both validate but disagree,
    # trust neither (honest skip beats a guessed/wrong selector).
    for fnname, sym in zip(e.get("called_fns", []), e.get("called_syms", [])):
        by_name = [b for b in (pack_name_selector(fnname, e["cls"], n)
                               for n in (len(margs), expected))
                   if b and b.count(":") == expected]
        by_m = mlink.get(sym) if mlink else None
        if by_m and by_m.count(":") == expected and by_name and by_m not in by_name:
            continue  # conflicting sources for this fn: skip both
        if by_m:
            cands.append(by_m)
        cands.extend(by_name)
    if mlink:
        for sym in e.get("extern_syms", []):
            if sym in mlink:
                cands.append(mlink[sym])
    m = re.search(r'OBJC2_SEL\("([^"]+)"', e.get("segment", ""))
    if m:
        cands.append(m.group(1))
    # Backward-declared pack names (decl precedes wrapper), then forward ones.
    # Raise methods encode the error slot as a final `error` segment, hence
    # the `expected` segment-count variant alongside `len(margs)`.
    for fnname in e.get("bwd_pack_fns", []):
        for nseg in (len(margs), expected):
            pk = pack_name_selector(fnname, e["cls"], nseg)
            if pk:
                cands.append(pk)
    for nseg in (len(margs), expected):
        pk = pack_selector(e.get("segment", ""), e["cls"], nseg)
        if pk:
            cands.append(pk)
    # High-level form forwarding to a `*_raw` sibling: borrow the sibling
    # body's sel_register literal (colon-validated below like every source).
    if e.get("sibling_selector"):
        cands.append(e["sibling_selector"])
    _sib = e.get("sibling_entry")
    if _sib is not None:
        if mlink:
            for _sym in (_sib.get("called_syms") or []) + (_sib.get("extern_syms") or []):
                if _sym in mlink:
                    cands.append(mlink[_sym])
        for _nseg in (len(margs), expected):
            _pk = pack_selector(_sib.get("segment", ""), e["cls"], _nseg)
            if _pk:
                cands.append(_pk)
    rec = reconstruct_selector(e["name"], [a for a, _ in margs])
    if "::" not in rec:
        cands.append(rec)
    for c in cands:
        if c.count(":") == expected:
            return c, is_class, margs
    raise Skip("selector unconfirmed (no sel_register/pack source)")


def map_type(tok: str, ctx: str, bound=None, bounds=None):
    tok = tok.strip()
    for _pfx in ("@Foundation.", "@AppKit."):
        if tok.startswith(_pfx):
            tok = tok[len(_pfx):]
            break
    opt = tok.endswith("?")
    if opt:
        tok = tok[:-1].strip()
    if tok == "NSStringEncoding":
        base = ENC_TYPE
    elif tok in SCALARS:
        base = SCALARS[tok]
    elif tok == "String":
        base = "std.ffi.CStr" if ctx == "param" else "objc.Id<objc.NsString>"
    elif tok == "Bytes":
        base = "[u8]" if ctx == "param" else "std.ffi.Ptr<u8>"
    elif tok == "S" or re.fullmatch(r"S\d+", tok):
        b = (bounds or {}).get(tok, bound)
        if b == "ToNSString":
            base = "objc.Id<objc.NsString>"
        elif b in ("ToNSObject", "ToObject", None):
            base = "objc.Id<objc.AnyObj>"
        else:
            raise Skip(f"generic bound {b} unmapped")
    elif tok == "Class":
        base = "objc.ObjcClass"
    elif tok == "Sel":
        base = "objc.ObjcSel"
    elif tok.split(".")[-1] in RECORD_MARKER:
        base = RECORD_MARKER[tok.split(".")[-1]]
    elif tok == "NSRange":
        base = "NsRange"
    elif tok == "NSEdgeInsets":
        base = "NsEdgeInsets"
    elif tok in ("UIEdgeInsets", "@UIKit.UIEdgeInsets"):
        # Round16-uikitprep: C struct by value (four CGFloat lanes, UIGeometry.h;
        # typedef of NSEdgeInsets where FOUNDATION_HAS_DIRECTIONAL_GEOMETRY).
        base = "UiEdgeInsets"
    elif tok == "NSOperatingSystemVersion":
        base = "NsOperatingSystemVersion"
    elif tok == "@CoreFoundation.CGPoint":
        base = "objc.CgPoint"
    elif tok == "@CoreFoundation.CGSize":
        base = "objc.CgSize"
    elif tok == "@CoreFoundation.CGRect":
        base = "objc.CgRect"
    elif tok in ("@CoreFoundation.CGVector", "@CoreGraphics.CGVector", "CGVector"):
        # Round16-uikitprep: C struct by value (dx/dy CGFloat, CGGeometry.h).
        base = "CgVector"
    elif tok in ("@CoreGraphics.CGPoint", "NSPoint"):
        base = "objc.CgPoint"
    elif tok in ("@CoreGraphics.CGSize", "NSSize"):
        base = "objc.CgSize"
    elif tok in ("@CoreGraphics.CGRect", "NSRect"):
        base = "objc.CgRect"
    elif tok in ("@CoreGraphics.CGPath", "@CoreGraphics.CGContext", "@CoreGraphics.CGImage"):
        base = "std.ffi.Ptr<u8>"
    elif tok == "@Objc2Runtime.CocoaError":
        # bulk probe: object-backed error type (CocoaError::from_object in
        # generated bodies), appears only in completion-handler blocks
        base = f"objc.Id<{CLASS_MARKER['NSError']}>"
    elif tok in ("@Dispatch.DispatchQueue", "@CoreFoundation.CFRunLoop"):
        # bulk probe: opaque GCD/CF pointers, same treatment as CGContext
        base = "std.ffi.Ptr<u8>"
    elif tok == "@Objc2Runtime.Ptr":
        base = "std.ffi.Ptr<u8>"
    elif tok.startswith("NSArrayOf["):
        base = f"objc.Id<{CLASS_MARKER['NSArray']}>"
    elif tok.startswith("NSSetOf["):
        base = f"objc.Id<{CLASS_MARKER['NSSet']}>"
    elif tok.startswith("NSDictionaryOf["):
        base = f"objc.Id<{CLASS_MARKER['NSDictionary']}>"
    elif tok.startswith("NSMutableArrayOf["):
        base = f"objc.Id<{CLASS_MARKER['NSMutableArray']}>"
    elif tok.startswith("NSMutableDictionaryOf["):
        base = f"objc.Id<{CLASS_MARKER['NSMutableDictionary']}>"
    elif tok in ("@Objc2Runtime.Bitflags[CAAutoresizingMask]", "@Objc2Runtime.Bitflags[CAEdgeAntialiasingMask]"):
        # NS_OPTIONS(unsigned int, ...) in CALayer.h; the upper half of a
        # 64-bit return register would be undefined.
        base = "u32"
    elif tok.startswith("@Objc2Runtime.Bitflags["):
        base = "u64"
    elif tok in CLASS_MARKER:
        base = f"objc.Id<{CLASS_MARKER[tok]}>"
    elif tok.startswith("@") and tok.split(".")[-1] in SCALARS:
        # BULK PROBE: module-qualified enum spelling (e.g. @CoreData.NSAttributeType)
        base = SCALARS[tok.split(".")[-1]]
    elif tok.startswith("@") and tok.split(".")[-1] in CLASS_MARKER:
        # BULK PROBE: module-qualified class spelling outside Foundation/AppKit
        base = f"objc.Id<{CLASS_MARKER[tok.split('.')[-1]]}>"
    elif tok in ("@CoreGraphics.CGColorSpace", "@CoreGraphics.CGEvent", "@CoreGraphics.CGColor",
                 "@Objc2Runtime.CGLPixelFormatObj", "@Objc2Runtime.CGLPBufferObj",
                 "@Objc2Runtime.CGLContextObj", "@Objc2Runtime.CGLTexObj"):
        # BULK PROBE: CF/C pointer typedefs (same treatment as CGPath/CGContext above)
        base = "std.ffi.Ptr<u8>"
    elif tok == "NSDirectionalEdgeInsets":
        # BULK PROBE: struct by value (top/leading/bottom/trailing f64)
        base = "NsDirectionalEdgeInsets"
    elif tok == "@CoreFoundation.CGAffineTransform":
        # BULK PROBE: struct by value (a,b,c,d,tx,ty f64); name avoids NsAffineTransform class marker
        base = "CgAffineTransform"
    elif tok == "@Objc2Runtime.CocoaError":
        # BULK PROBE: completion-handler error args cross as AnyObj (29 own skips).
        base = "objc.Id<objc.AnyObj>"
    elif tok.startswith("@Objc2Runtime."):
        # BULK PROBE: runtime helper types (Block/Class/MainThreadMarker...) stay unmapped
        raise Skip(f"unmapped type {tok}")
    elif re.fullmatch(r"[A-Z][A-Za-z0-9]*", tok.split(".")[-1] if tok.startswith("@") else tok):
        # BULK PROBE auto-marker: unknown classlike token -> local marker struct.
        # Delegate/DataSource tokens not in CLASS_MARKER (not spec-listed) -> AnyObj.
        _core = tok.split(".")[-1] if tok.startswith("@") else tok
        if _core in NONCLASS_TOKENS:
            raise Skip(f"unmapped type {tok}")
        if _core in BULK_ENUM_TOKENS:
            base = BULK_ENUM_TOKENS[_core]
        elif _core.endswith("Delegate") or _core.endswith("DataSource"):
            base = "objc.Id<objc.AnyObj>"
        else:
            base = f"objc.Id<{register_marker(_core)}>"
    elif tok.startswith("ArrayView["):
        raise Skip(f"variadic ArrayView param {tok}")
    elif tok.startswith("Ref[") or "Out[" in tok:
        raise Skip(f"ref/out param {tok}")
    elif "->" in tok or tok.startswith("("):
        raise Skip(f"complex type {tok}")
    elif tok.startswith("NSMutableOrderedSetOf["):
        base = f"objc.Id<{marker_of('NSMutableOrderedSet')}>"
    elif tok.startswith("NSOrderedSetOf["):
        base = f"objc.Id<{marker_of('NSOrderedSet')}>"
    elif tok in BULK_ENUM_TOKENS:
        # bulk probe: census enum token (pub enum / Bitflags inner /
        # enum_from_i64 evidence / explicit residual list) -> scalar word
        base = BULK_ENUM_TOKENS[tok]
    elif tok in BULK_CLASS_TOKENS:
        # bulk probe: ObjC class token (316 structs or NS/UI receiver
        # evidence) -> auto marker; protocols -> objc.AnyObj via marker_of
        base = f"objc.Id<{marker_of(tok)}>"
    else:
        raise Skip(f"unmapped type {tok}")
    if opt:
        if base == "()":
            raise Skip("optional Unit")
        return f"Option<{base}>"
    return base


def map_block_sig(sig: str, method: str):
    m = re.match(r"\((.*)\)\s*->\s*(\S+)$", sig.strip(), re.DOTALL)
    if not m:
        raise Skip(f"block sig unparsed: {sig}")
    argtoks = [a.strip() for a in split_top(m.group(1))]
    ret = m.group(2).strip()
    blood_args = []
    stop_ref = False
    for a in argtoks:
        if a == "Ref[Bool]":
            stop_ref = True
            blood_args.append("mut bool")
        else:
            blood_args.append(map_type(a, "param"))
    if ret == "Bool" and not stop_ref and method.startswith("enumerate"):
        blood_args.append("mut bool")
        blood_ret = "()"
    elif ret == "NSComparisonResult":
        blood_ret = "i64"
    elif ret in ("Bool", "Unit"):
        blood_ret = "bool" if ret == "Bool" else "()"
    else:
        raise Skip(f"block return {ret}")
    fn_sig = f"fn({', '.join(blood_args)}) -> {blood_ret}"
    closure_ty = f"({', '.join(blood_args)}) -> {blood_ret}"
    return fn_sig, closure_ty


def sanitize_param(name: str) -> str:
    n = name.rstrip("~?")
    if n in KEYWORDS:
        n = n + "_"
    return n


def split_camel(s: str):
    toks, cur = [], ""
    for i, ch in enumerate(s):
        if ch.isupper() and cur and (cur[-1].islower() or cur[-1].isdigit()):
            toks.append(cur)
            cur = ch
        elif ch.isupper() and cur and cur[-1].isupper() and i + 1 < len(s) and s[i + 1].islower():
            toks.append(cur)
            cur = ch
        else:
            cur += ch
    if cur:
        toks.append(cur)
    return toks


def const_screaming(objc_name: str) -> str:
    s = objc_name[2:] if objc_name.startswith("NS") else objc_name
    new = ("NS_" if R5_ON else "NS") + "_".join(t.upper() for t in split_camel(s))
    _record("consts", ("NS" + "_".join(t.upper() for t in split_camel(s))), new)
    return new


# ---- ctx word planning for raise trampolines ----

def ctx_words_for(blood_type: str):
    """Return list of word-kind descriptors for one param blood type."""
    m = re.fullmatch(r"objc\.Id<(.+)>", blood_type)
    if m:
        return [("id", m.group(1))]
    m = re.fullmatch(r"Option<objc\.Id<(.+)>>", blood_type)
    if m:
        return [("optid", m.group(1))]
    if blood_type == ENC_TYPE:
        return [("nsencoding",)]
    if blood_type == "objc.ObjcClass":
        return [("cls",)]
    if blood_type == "objc.ObjcSel":
        return [("sel",)]
    if blood_type in ("u64", "i64", "u32", "i32", "u16", "i16", "u8", "i8", "bool", "f64", "f32"):
        return [(blood_type,)]
    if blood_type == "NsOperatingSystemVersion":
        return [("nsosversion",)]
    if blood_type == "NsRange":
        return [("range",)]
    if blood_type == "NsEdgeInsets":
        return [("edge",)]
    if blood_type == "UiEdgeInsets":
        return [("uiedge",)]
    if blood_type == "CgVector":
        return [("cgvector",)]
    if blood_type == "objc.CgPoint":
        return [("cgpoint",)]
    if blood_type == "objc.CgSize":
        return [("cgsize",)]
    raise Skip(f"raise ctx uncrossable param type {blood_type}")


def word_count(desc):
    return {"range": 2, "edge": 4, "uiedge": 4, "cgvector": 2, "cgpoint": 2, "cgsize": 2, "nsosversion": 3}.get(desc[0], 1)


def wrapper_word_exprs(pname, blood_type, desc):
    k = desc[0]
    if k == "id":
        return [f"objc.Id.raw_value<{desc[1]}>({pname})"]
    if k == "optid":
        return [f"match {pname} {{ .Some(id) => objc.Id.raw_value<{desc[1]}>(id), .None => 0u64 }}"]
    if k == "nsencoding":
        return [f"{ENC_TYPE}.raw({pname})"]
    if k == "cls":
        return [f"objc.ObjcClass.raw_value({pname})"]
    if k == "sel":
        return [f"objc.ObjcSel.raw_value({pname})"]
    if k == "u64":
        return [pname]
    if k == "i64":
        return [f"{pname}.to_u64()"]
    if k in ("u32", "u16", "u8"):
        return [f"{pname}.to_u64()"]
    if k in ("i32", "i16", "i8"):
        return [f"{pname}.to_i64().to_u64()"]
    if k == "bool":
        return [f"if {pname} {{ 1u64 }} else {{ 0u64 }}"]
    if k == "f64":
        return [f"{pname}.to_bits()"]
    if k == "f32":
        return [f"{pname}.to_bits().to_u64()"]
    if k == "nsosversion":
        return [f"{pname}.major_version.to_u64()", f"{pname}.minor_version.to_u64()", f"{pname}.patch_version.to_u64()"]
    if k == "range":
        return [f"{pname}.location", f"{pname}.length"]
    if k == "edge":
        return [f"{pname}.top.to_bits()", f"{pname}.left.to_bits()", f"{pname}.bottom.to_bits()", f"{pname}.right.to_bits()"]
    if k == "uiedge":
        return [f"{pname}.top.to_bits()", f"{pname}.left.to_bits()", f"{pname}.bottom.to_bits()", f"{pname}.right.to_bits()"]
    if k == "cgvector":
        return [f"{pname}.dx.to_bits()", f"{pname}.dy.to_bits()"]
    if k == "cgpoint":
        return [f"{pname}.x.to_bits()", f"{pname}.y.to_bits()"]
    if k == "cgsize":
        return [f"{pname}.width.to_bits()", f"{pname}.height.to_bits()"]
    raise Skip(f"ctx wrapper expr {k}")


def body_reconstruct(pname, blood_type, desc, idx):
    """Return (let_line, forget_line_or_None) for reconstructing param from buf[idx]."""
    k = desc[0]
    w = f"buf[{idx}]"
    if k == "id":
        return (f"        let {pname} = objc.Id.from_raw_unchecked<{desc[1]}>({w})",
                f"        objc.Id.forget<{desc[1]}>(move {pname})")
    if k == "optid":
        return (f"        let {pname}: Option<objc.Id<{desc[1]}>> = if {w} == 0u64 {{ Option.None }} else {{ Option.Some(objc.Id.from_raw_unchecked<{desc[1]}>({w})) }}",
                f"        match move {pname} {{ .Some(id) => objc.Id.forget<{desc[1]}>(move id), .None => () }}")
    if k == "nsencoding":
        return (f"        let {pname}: {ENC_TYPE} = {ENC_TYPE}.from_raw({w})", None)
    if k == "cls":
        return (f"        let {pname} = objc.ObjcClass.from_raw_unchecked({w})", None)
    if k == "sel":
        return (f"        let {pname} = objc.ObjcSel.from_raw_unchecked({w})", None)
    conv = {
        "u64": w, "i64": f"{w}.to_i64()", "u32": f"{w}.to_u32()", "i32": f"{w}.to_i32()",
        "u16": f"{w}.to_u16()", "i16": f"{w}.to_i16()", "u8": f"{w}.to_u8()", "i8": f"{w}.to_i8()",
        "bool": f"{w} != 0u64", "f64": f"std.f64.from_bits({w})", "f32": f"std.f32.from_bits({w}.to_u32())",
    }
    if k in conv:
        return (f"        let {pname}: {blood_type} = {conv[k]}", None)
    if k == "nsosversion":
        return (f"        let {pname} = NsOperatingSystemVersion {{ major_version: buf[{idx}].to_i64(), minor_version: buf[{idx + 1}].to_i64(), patch_version: buf[{idx + 2}].to_i64() }}", None)
    if k == "range":
        return (f"        let {pname} = NsRange {{ location: buf[{idx}], length: buf[{idx + 1}] }}", None)
    if k == "edge":
        return (f"        let {pname} = NsEdgeInsets {{ top: std.f64.from_bits(buf[{idx}]), left: std.f64.from_bits(buf[{idx + 1}]), bottom: std.f64.from_bits(buf[{idx + 2}]), right: std.f64.from_bits(buf[{idx + 3}]) }}", None)
    if k == "uiedge":
        return (f"        let {pname} = UiEdgeInsets {{ top: std.f64.from_bits(buf[{idx}]), left: std.f64.from_bits(buf[{idx + 1}]), bottom: std.f64.from_bits(buf[{idx + 2}]), right: std.f64.from_bits(buf[{idx + 3}]) }}", None)
    if k == "cgvector":
        return (f"        let {pname} = CgVector {{ dx: std.f64.from_bits(buf[{idx}]), dy: std.f64.from_bits(buf[{idx + 1}]) }}", None)
    if k == "cgpoint":
        return (f"        let {pname} = objc.CgPoint {{ x: std.f64.from_bits(buf[{idx}]), y: std.f64.from_bits(buf[{idx + 1}]) }}", None)
    if k == "cgsize":
        return (f"        let {pname} = objc.CgSize {{ width: std.f64.from_bits(buf[{idx}]), height: std.f64.from_bits(buf[{idx + 1}]) }}", None)
    raise Skip(f"ctx reconstruct {k}")


def scalar_to_word_expr(var: str, blood_type: str):
    if blood_type == "bool":
        return f"if {var} {{ 1u64 }} else {{ 0u64 }}"
    if blood_type == "f64":
        return f"{var}.to_bits()"
    if blood_type == "f32":
        return f"{var}.to_bits().to_u64()"
    if blood_type in ("i64", "i32", "i16", "i8"):
        return f"{var}.to_i64().to_u64()" if blood_type != "i64" else f"{var}.to_u64()"
    return f"{var}.to_u64()"


def word_to_scalar_expr(word: str, blood_type: str):
    conv = {
        "u64": word, "i64": f"{word}.to_i64()", "u32": f"{word}.to_u32()", "i32": f"{word}.to_i32()",
        "u16": f"{word}.to_u16()", "i16": f"{word}.to_i16()", "u8": f"{word}.to_u8()", "i8": f"{word}.to_i8()",
        "bool": f"{word} != 0u64", "f64": f"std.f64.from_bits({word})", "f32": f"std.f32.from_bits({word}.to_u32())",
    }
    return conv[blood_type]


# ---- pack-bridge planning for tuple returns / object Out params ----

OUT_TOKEN_RE = re.compile(r"^(?:@Objc2Runtime\.)?(Out|Ref)\[(.+)\]$")


def tuple_lanes(ret: str):
    """Split a MoonBit tuple return token into lane tokens, or None."""
    r = ret.strip()
    if not r.startswith("("):
        return None
    inner = r[1:-1] if r.endswith(")") else r[1:]
    return [x.strip() for x in split_top(inner) if x.strip()]


def out_token_inner(atype: str):
    """Return inner token for Out[T]/Ref[T] params, else None."""
    m = OUT_TOKEN_RE.match(atype.strip())
    return m.group(2).strip() if m else None


def strip_mod_prefix(tok: str) -> str:
    """Strip a leading @Foundation./@AppKit. module prefix (as map_type does).

    AppKit-generated signatures qualify cross-module types, e.g.
    Out[@Foundation.NSArray]; the local class tables key on the bare name."""
    for _pfx in ("@Foundation.", "@AppKit."):
        if tok.startswith(_pfx):
            return tok[len(_pfx):]
    return tok


def is_object_out_token(atype: str) -> bool:
    inner = out_token_inner(atype)
    if inner is None:
        return False
    inner = strip_mod_prefix(inner)
    return inner not in SCALARS and inner != "NSStringEncoding"


def is_bridge_candidate(e) -> bool:
    if tuple_lanes(e["ret"]) is not None:
        return True
    return any(is_object_out_token(t) for _, t in e["params"])


def pascal_case(snake: str) -> str:
    return "".join(p[:1].upper() + p[1:] for p in snake.split("_") if p)


def bridge_scalar_blood_type(inner: str):
    """Blood type for a scalar out lane inner token, or None if not scalar."""
    inner = strip_mod_prefix(inner.strip())
    if inner == "NSStringEncoding":
        return ENC_TYPE
    if inner in SCALARS and inner != "Unit":
        return SCALARS[inner]
    if inner in BULK_ENUM_TOKENS:
        return BULK_ENUM_TOKENS[inner]
    return None


def c_scalar_type(token: str, bt: str):
    """C type name for a scalar MoonBit token in bridge code, or None."""
    t = token.strip().rstrip("?")
    if t.startswith("@Objc2Runtime.Bitflags[") and t.endswith("]"):
        return t[len("@Objc2Runtime.Bitflags["):-1]
    table = {
        "UInt64": "NSUInteger", "Int64": "NSInteger",
        "UInt32": "uint32_t", "Int32": "int32_t",
        "UInt16": "uint16_t", "Int16": "int16_t",
        "Bool": "BOOL", "Double": "double", "Float": "float",
        "NSStringEncoding": "NSStringEncoding",
    }
    if t in table:
        return table[t]
    return {
        "u64": "NSUInteger", "i64": "NSInteger", "u32": "uint32_t", "i32": "int32_t",
        "u16": "uint16_t", "i16": "int16_t", "bool": "BOOL", "f64": "double", "f32": "float",
        ENC_TYPE: "NSStringEncoding",
    }.get(bt)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mbt-generated", default=DEFAULT_MBT)
    ap.add_argument("--spec", default=os.path.join(os.path.dirname(__file__), "spec.json"))
    ap.add_argument("--out-dir", default=DEFAULT_OUT)
    ap.add_argument("--rename-map-out", default=None,
                    help="write accumulated Phase-B rename map JSON (legacy -> new) here")
    args = ap.parse_args()

    spec = json.load(open(args.spec))
    pkg_name = spec["package"]["name"]
    classes = spec["classes"]
    for _dep, _dep_file in (spec.get("type_imports") or {}).items():
        with open(os.path.join(os.path.dirname(args.spec), _dep_file)) as _f:
            import_types(_dep, json.load(_f))
    for _cls in classes:  # BULK PROBE: every spec class gets a marker (no KeyError)
        if _cls not in CLASS_MARKER:
            register_marker(_cls)
    subclasses_spec = spec.get("subclasses", []) or []
    _sub_slugs_seen = set()
    for _sub in subclasses_spec:
        validate_subclass_spec(_sub, set(classes))
        if _sub["class"] in _sub_slugs_seen:
            raise ValueError(f"subclasses: duplicate class {_sub['class']!r}")
        _sub_slugs_seen.add(_sub["class"])
        register_marker(_sub["class"])  # marker added to used_markers below
    SPEC_SELECTORS.update(spec.get("selectors", {}))
    superclasses = spec.get("superclasses", {})
    # Protocol methods are not on the superclass chain (CALayer gets
    # beginTime/speed/... from CAMediaTiming): {class: [adopted protocols]}.
    adopted = spec.get("adopted_protocols", {})
    ret_over = spec.get("return_overrides", {})
    param_over = spec.get("param_overrides", {})
    async_specs = spec.get("async_completions", [])
    _mbt_paths = [p.strip() for p in args.mbt_generated.split(",") if p.strip()]
    parsed = []
    mlink = {}
    pack_index = {}
    for _p in _mbt_paths:
        parsed.extend(parse_file(open(_p).read(), classes))
        mlink.update(build_mlink(_p))
        pack_index.update(build_pack_index(_p))
    # Spec key `renames` ({"Cls::method": name}): mbt-objc2 shortens
    # setCompletionBlock: to `set`, which says nothing on a service.
    for _e in parsed:
        _e["name"] = spec.get("renames", {}).get(f"{_e['cls']}::{_e['name']}", _e["name"])
    # Round13 floatfix: facades widen ObjC float to Double; rewrite the
    # parsed tokens to Float where body/pack evidence proves float ABI
    # (see apply_float_abi_evidence) so emitted ops cross as f32.
    _float_stats = apply_float_abi_evidence(parsed, pack_index)
    if _float_stats:
        print(f"float-abi evidence rewrites (Double->Float): {dict(sorted(_float_stats.items()))}")
    src = "".join(open(_p).read() for _p in _mbt_paths)  # for const tables
    own_src = open(_mbt_paths[-1]).read()  # the package's own framework comes last
    # bulk probe: census-derived token tables from the generated sources.
    _structs = set(re.findall(r"pub(?:\(all\))? struct (\w+)\(Object\)", src))
    _anc = {}
    _lower = {s.lower(): s for s in _structs}
    for _c, _s in re.findall(r"pub fn (\w+)::as_(\w+)", src):
        _anc.setdefault(_c, set()).add(_lower.get(_s, _s))
    BULK_PROTOCOL_TOKENS.update(
        c for c in _structs
        if c not in ("NSObject", "NSProxy", "NSDistantObject", "NSProtocolChecker")
        and "NSObject" not in _anc.get(c, set()))
    _enum_toks = set(re.findall(r"pub enum (\w+)", src)) | set(re.findall(r"Bitflags\[(\w+)\]", src))
    for _e in parsed:
        _seg = _e.get("segment", "")
        if "enum_from_i64" in _seg or "enum_to_i64" in _seg:
            for _t in [t for _, t in _e["params"]] + [_e["ret"]]:
                for _w in re.findall(r"[A-Z][A-Za-z0-9_]*", _t):
                    if re.fullmatch(r"(NS|UI)[A-Z].*", _w):
                        _enum_toks.add(_w)
    for _tok in sorted(BULK_ENUM_WIDTH):
        BULK_ENUM_TOKENS.setdefault(_tok, BULK_ENUM_WIDTH[_tok])
    for _tok in sorted(_enum_toks):
        if _tok in SCALARS or _tok in CLASS_MARKER or _tok in _structs:
            continue
        BULK_ENUM_TOKENS.setdefault(_tok, "i64")
    # Newtype enum wrappers: `pub struct X(UInt64)` style (e.g.
    # NSLinguisticTaggerUnit) carry scalar width in the inner type.
    _NEWTYPE_W = {"UInt64": "u64", "Int64": "i64", "UInt32": "u32", "Int32": "i32",
                  "UInt16": "u16", "Int16": "i16", "Int": "i64"}
    for _n, _w in re.findall(r"pub(?:\(all\))? struct (\w+)\((UInt64|Int64|UInt32|Int32|UInt16|Int16|Int)\)", src):
        BULK_ENUM_TOKENS.setdefault(_n, _NEWTYPE_W[_w])
    _receivers = set(re.findall(r"\b((?:NS|UI)[A-Z][A-Za-z0-9_]*)\s*::", src))
    BULK_CLASS_TOKENS.update(_structs)
    BULK_CLASS_TOKENS.update(t for t in _receivers if t not in BULK_ENUM_TOKENS)
    by_class = {}
    for e in parsed:
        by_class.setdefault(e["cls"], []).append(e)

    # NSStringEncoding const table from generated file (pub const NAME : UInt64 = NUL)
    enc_consts = []
    seen_enc = set()
    for cname, cval in re.findall(r"pub const (\w*StringEncoding) : UInt64 = (\d+)UL", src):
        if cname not in seen_enc:
            seen_enc.add(cname)
            enc_consts.append((cname, cval))
    need_encoding = "NSStringEncoding" in src and any(
        t == "NSStringEncoding" or t == "Ref[NSStringEncoding]"
        for e in parsed for _, t in e["params"]
    ) or any(e["ret"] == "NSStringEncoding" for e in parsed)

    bridge_enabled = bool(spec["package"].get("bridge_out"))
    coverage = []
    services = {}
    wrappers = []   # free fns + bodies (raise trampolines)
    bridge_structs = []       # Blood @repr(C) out structs
    bridge_services = {}      # recv_cls -> extern op lines (Gen{Cls}Bridge)
    bridge_wrappers = []      # free wrapper fns
    bridge_c_structs = {}     # opname -> C typedef text
    bridge_c_fns = []         # C bridge fn texts
    bridge_c_helpers = set()  # bitcast helpers needed by bridge_out.m
    bridge_need_encoding = False
    makers = {}
    once_makers = {}          # fn_sig -> closure_ty (@objc_block("once") makers)
    async_wrappers = []       # slot helpers + async blocking wrappers
    async_shapes_done = set() # slot shapes already emitted (dedup by shape)
    async_retain_done = set() # completion param types already emitted
    async_slot_word_done = False
    async_factory_needed = False  # a custom_queue async spec emitted the C factory
    async_factory_symbol = f"blood_{pkg_name}_nsurlsession_custom_queue_session"
    symbols = []
    symbols_set = set()
    def add_symbol(s):
        if s not in symbols_set:
            symbols_set.add(s)
            symbols.append(s)
    bridges = []       # C bodies for bridge.m (ArrayView `:count:` methods)
    bridge_syms = set()
    used_markers = set()
    for _cls in classes:  # BULK PROBE: receiver markers defined even if unused in sigs
        _mk = CLASS_MARKER.get(_cls)
        if _mk and not _mk.startswith("objc."):
            used_markers.add(_mk)
    for _sub in subclasses_spec:  # custom subclass markers defined even if unused in sigs
        _mk = CLASS_MARKER.get(_sub["class"])
        if _mk and not _mk.startswith("objc."):
            used_markers.add(_mk)
    need_nsrange = False
    need_edgeinsets = False
    need_dirinsets = False  # BULK PROBE
    need_cgaffine = False  # BULK PROBE
    need_uiedgeinsets = False  # round16-uikitprep
    need_cgvector = False  # round16-uikitprep
    raise_support_needed = False
    for cls in classes:
        add_symbol(cls)
    add_symbol("_Block_copy")
    for _s in spec["package"].get("overlay_symbols", []):  # used by handwritten overlay.blood
        add_symbol(_s)

    def plan_params(e):
        """Return (blood_params, is_class, margs); raises Skip."""
        nonlocal need_nsrange, need_edgeinsets, need_dirinsets, need_cgaffine, need_uiedgeinsets, need_cgvector  # BULK PROBE (+2), round16 (+2)
        cls, name = e["cls"], e["name"]
        bound, bounds = e["bound"], e["bounds"]
        selector, is_class, margs = selector_of(e, mlink)
        overrides = param_over.get(f"{cls}::{name}", {})
        blood_params = []
        for aname, atype in margs:
            pname = sanitize_param(aname)
            if aname in overrides:
                ov = overrides[aname]  # e.g. "mut u64"
                bits = ov.split(None, 1)
                if len(bits) == 2 and bits[0] in ("mut", "move", "@ptr"):
                    blood_params.append((pname, bits[1], bits[0] + " "))
                else:
                    blood_params.append((pname, ov, ""))
                continue
            if atype == "Bytes" and aname.rstrip("~?") in ("arg_list", "arguments"):
                raise Skip("variadic Bytes (C varargs/va_list) param")
            elif atype == "Bytes":
                blood_params.append((pname, "[u8]", "@ptr "))
            elif atype.startswith("Ref[") and atype.endswith("]"):
                inner = atype[4:-1].strip()
                _inner_core = inner.split(".")[-1]  # BULK PROBE: @Foundation.NSRectEdge etc
                if _inner_core in SCALARS and _inner_core != "Unit":
                    blood_params.append((pname, SCALARS[_inner_core], "mut "))
                elif inner == "NSStringEncoding":
                    blood_params.append((pname, ENC_TYPE, "mut "))
                elif inner in BULK_ENUM_TOKENS:
                    blood_params.append((pname, BULK_ENUM_TOKENS[inner], "mut "))
                elif inner == "Bool":
                    blood_params.append((pname, "bool", "mut "))
                else:
                    raise Skip(f"ref/out param {atype}")
            elif "->" in atype and atype.strip().startswith("("):
                fn_sig, closure_ty = map_block_sig(atype, name)
                if "UiEdgeInsets" in fn_sig:
                    need_uiedgeinsets = True
                if "CgVector" in fn_sig:
                    need_cgvector = True
                makers[fn_sig] = closure_ty
                blood_params.append((pname, f"objc.ObjcBlock<{fn_sig}>", ""))
            elif atype.startswith("@Objc2Runtime.Block"):
                raise Skip("raw Block param without high-level form")
            else:
                bt = map_type(atype, "param", bound, bounds)
                if bt == "NsRange":
                    need_nsrange = True
                if bt == "NsEdgeInsets":
                    need_edgeinsets = True
                if bt == "NsDirectionalEdgeInsets":
                    need_dirinsets = True
                if bt == "CgAffineTransform":
                    need_cgaffine = True
                if bt == "UiEdgeInsets":
                    need_uiedgeinsets = True
                if bt == "CgVector":
                    need_cgvector = True
                prefix = "move " if bt in RECORD_TYPES else ""
                blood_params.append((pname, bt, prefix))
        return blood_params, is_class, margs, selector

    def fmt_params(blood_params, receiver):
        seen = {receiver[0]}
        out = [receiver[1]]
        for n, t, pfx in blood_params:
            base, nn, k = n, n, 2
            while nn in seen:
                nn = f"{base}_{k}"
                k += 1
            seen.add(nn)
            out.append(f"{pfx}{nn}: {t}")
        return out

    def emit_plain(e, recv_cls, opname_override=None, plain_return=None, extra_params=None):
        blood_params, is_class, margs, selector = plan_params(e)
        ret = e["ret"]
        key = f"{e['cls']}::{e['name']}"
        if plain_return is not None:
            blood_ret = plain_return
        elif key in ret_over:
            blood_ret = ret_over[key]
        elif e["name"] in ("alloc", "new") and is_class:
            blood_ret = f"objc.Retained<{marker_of(recv_cls)}>"
        elif is_init_name(e["name"]) and not is_class:
            blood_ret = f"objc.Retained<{marker_of(recv_cls)}>"
        elif ret == "Bytes":
            blood_ret = "std.ffi.Ptr<u8>"
        elif ret == "Unit":
            blood_ret = None
        else:
            blood_ret = map_type(ret, "return", e["bound"], e["bounds"])
            if blood_ret and "NsRange" in blood_ret:
                nonlocal_nsrange_set()
            if blood_ret and "NsEdgeInsets" in blood_ret:
                nonlocal_edge_set()
            if blood_ret and "NsDirectionalEdgeInsets" in blood_ret:
                nonlocal_dir_set()
            if blood_ret and "CgAffineTransform" in blood_ret:
                nonlocal_cgaf_set()
            if blood_ret and "UiEdgeInsets" in blood_ret:
                nonlocal_uiedge_set()
            if blood_ret and "CgVector" in blood_ret:
                nonlocal_cgvector_set()
        all_params = list(blood_params) + (extra_params or [])
        if is_class:
            plist = fmt_params(all_params, ("cls", "cls: objc.ObjcClass"))
        else:
            plist = fmt_params(all_params, ("obj", f"obj: objc.Id<{marker_of(recv_cls)}>"))
        opname = fit_ident(opname_override or f"{recv_cls.lower()}_{e['name']}")  # BULK PROBE fit
        bname = register_op(svc_name(recv_cls), blood_op_name(recv_cls, opname), opname)
        ret_clause = "" if blood_ret is None else f" -> {blood_ret}"
        line = f'    @objc("{selector}")\n    fn {bname}({", ".join(plist)}){ret_clause};'
        services.setdefault(recv_cls, []).append(line)
        if selector not in symbols:
            add_symbol(selector)
        for _, bt, _ in all_params + ([("r", blood_ret, "")] if blood_ret else []):
            for mk in OWN_MARKERS:
                if mk in bt:
                    used_markers.add(mk)
        return {
            "opname": opname, "bname": bname, "selector": selector, "is_class": is_class,
            "blood_params": all_params, "blood_ret": blood_ret, "margs": margs,
        }

    def nonlocal_nsrange_set():
        nonlocal need_nsrange
        need_nsrange = True

    def nonlocal_edge_set():
        nonlocal need_edgeinsets
        need_edgeinsets = True

    def nonlocal_dir_set():  # BULK PROBE
        nonlocal need_dirinsets
        need_dirinsets = True

    def nonlocal_cgaf_set():  # BULK PROBE
        nonlocal need_cgaffine
        need_cgaffine = True

    def nonlocal_uiedge_set():  # round16-uikitprep
        nonlocal need_uiedgeinsets
        need_uiedgeinsets = True

    def nonlocal_cgvector_set():  # round16-uikitprep
        nonlocal need_cgvector
        need_cgvector = True

    def emit_raise(e, recv_cls, status_label, opname_override=None):
        nonlocal raise_support_needed
        cls, name = e["cls"], e["name"]
        if name.startswith("new_"):
            raise Skip("new_* MoonBit convenience (alloc+init wrapper, not an ObjC selector)")
        ret = e["ret"]
        if ret.startswith("("):
            raise Skip("tuple return")
        # eligibility: every param must be ctx-crossable
        blood_params, is_class, margs, selector = plan_params(e)
        for aname, atype in margs:
            if atype == "Bytes" or atype.startswith("["):
                raise Skip("raise with Bytes param: ctx slice crossing unsupported")
            if atype == "String":
                raise Skip("raise with CStr param: no CStr-from-raw constructor")
            if "->" in atype and atype.strip().startswith("("):
                raise Skip("raise with block param: ctx block crossing unsupported")
            if "Out[" in atype:
                raise Skip("raise with ref/out param: phase-2")
            if atype.startswith("Ref["):
                _inner = atype.split(" = ")[0].strip()[4:-1].strip()
                if not ((_inner in SCALARS and _inner != "Unit") or _inner == "NSStringEncoding"):
                    raise Skip("raise with ref/out param: phase-2")
        is_init = is_init_name(name) and not is_class
        if is_init:
            _chain = [recv_cls]
            _cur = superclasses.get(recv_cls)
            while _cur:
                _chain.append(_cur)
                _cur = superclasses.get(_cur)
            if not any(e2["name"] == "alloc" for _c in _chain for e2 in by_class.get(_c, [])):
                raise Skip("raise init: no alloc op for receiver class")
        # return shape
        if ret == "Bytes":
            raise Skip("raise returning Bytes: Ptr return over ctx unsupported")
        plain_ret = None
        wrapper_ret = None
        result_kind = None  # "id" | "optid" | "scalar" | "unit"
        result_marker = None
        if ret == "Unit":
            result_kind = "unit"
        elif ret.endswith("?"):
            inner = ret[:-1]
            bt = map_type(inner, "return", e["bound"], e["bounds"])
            plain_ret = f"Option<{bt}>"
            wrapper_ret = plain_ret
            result_kind = "optid" if bt.startswith("objc.Id<") else "scalar"
            result_marker = bt
        else:
            bt = map_type(ret, "return", e["bound"], e["bounds"])
            if bt.startswith("objc.Id<"):
                plain_ret = f"Option<{bt}>"
                wrapper_ret = bt
                result_kind = "id"
                result_marker = bt
            elif bt.startswith("objc.Retained<"):
                raise Skip("raise returning Retained: trampoline shape not yet runtime-proven")
            else:
                plain_ret = bt
                wrapper_ret = bt
                result_kind = "scalar"
                result_marker = bt
        if is_init:
            plain_ret = f"Option<objc.Id<{marker_of(recv_cls)}>>"
            wrapper_ret = f"objc.Retained<{marker_of(recv_cls)}>"
            result_kind = "id"
            result_marker = f"objc.Id<{marker_of(recv_cls)}>"
        if not is_init and result_kind in ("scalar", "optid") and bt in RECORD_TYPES:
            raise Skip("raise returning by-value record: ctx result crossing unsupported (plain op only)")
        if "NsRange" in (plain_ret or ""):
            nonlocal_nsrange_set()
        if "NsEdgeInsets" in (plain_ret or ""):
            nonlocal_edge_set()
        if "UiEdgeInsets" in (plain_ret or ""):
            nonlocal_uiedge_set()
        if "CgVector" in (plain_ret or ""):
            nonlocal_cgvector_set()

        # ROUND6 (raise2id lane): >=2 Id params are allowed — every Id crosses
        # as one u64 ctx word (wrapper `Id.raw_value`, body reconstructs via
        # `Id.from_raw_unchecked` + `Id.forget`). Hand probes (lane FINDINGS,
        # probe_logs/probe_ii_*): this exact shape passes `blood check` and a
        # live -[NSFileManager copyItemAtPath:toPath:error:] run. The earlier
        # "(probed)" blanket refusal predates/does not reproduce on this
        # shape; residual refusals, if any, are narrowed below per-shape.
        opname = fit_ident(opname_override or f"{recv_cls.lower()}_{name}")  # BULK PROBE fit
        plain_name = opname + "_plain"
        # word plan: receiver (instance only) + params + result_raw + error_raw
        # Scalar Ref[T] params (plan_params already mapped them to `mut`
        # scalar params) cross in + write back out through the same ctx word:
        # the body reconstructs the word, passes it `mut` to the plain op,
        # then stores the (possibly updated) word back before copy_out; the
        # wrapper assigns it back to its `mut` param on success.
        ref_out_names = set()
        for _an, _at in margs:
            _t = _at.split(" = ")[0].strip()
            if _t.startswith("Ref[") and _t.endswith("]"):
                _inner = _t[4:-1].strip()
                if (_inner in SCALARS and _inner != "Unit") or _inner == "NSStringEncoding":
                    ref_out_names.add(sanitize_param(_an))
        descs = []  # (pname, blood_type, desc)
        if not is_class:
            descs.append(("obj", f"objc.Id<{marker_of(recv_cls)}>", ("id", marker_of(recv_cls))))
        for pname, bt, pfx in blood_params:
            if pfx and pname not in ref_out_names:
                raise Skip("raise with mut/move param: ctx crossing unsupported")
            ws = ctx_words_for(bt)
            descs.append((pname, bt, ws[0]))
        # ctx struct fields w0..w{n-1}, result_raw, error_raw
        word_total = sum(word_count(d) for _, _, d in descs) + 2
        ctx_type = "".join(p[:1].upper() + p[1:] for p in opname.split("_")) + "Ctx"
        body_symbol = f"blood_{pkg_name}_{opname}"
        svc = svc_name(recv_cls)
        # ROUND4: GenNSString/GenNSError live in the foundation package.
        # When this package is not foundation itself (but deps it, gated in
        # emit()), qualify the error-translation services and the NsError
        # marker cross-package; same-package output is byte-identical.
        _cross_err = not ("NSString" in classes and "NSError" in classes)
        _str_svc = f"foundation.{svc_name('NSString')}" if _cross_err else svc_name("NSString")
        _err_svc = f"foundation.{svc_name('NSError')}" if _cross_err else svc_name("NSError")
        _err_marker = "foundation.NsError" if _cross_err else "NsError"

        # --- plain op ---
        plain = emit_plain(e, recv_cls, opname_override=plain_name,
                           plain_return=plain_ret,
                           extra_params=[("error_slot", RAISE_ERR_SLOT, "mut ")])
        cb_bname = register_op(svc, blood_op_name(recv_cls, opname + "_cb"), opname + "_cb")
        line_cb = f'    @c_symbol("{body_symbol}")\n    fn {cb_bname}() -> std.ffi.CFn<fn(Option<std.ffi.Ptr<u8>>) -> ()>;'
        services.setdefault(recv_cls, []).append(line_cb)
        add_symbol(body_symbol)
        for s in ("posix_memalign", "free", "memcpy", "domain", "localizedDescription"):
            add_symbol(s)
        raise_support_needed = True

        # --- ctx struct ---
        fields = [f"    pub w{i}: u64," for i in range(word_total - 2)]
        fields += ["    pub result_raw: u64,", "    pub error_raw: u64,"]
        ctx_block = ["@derive(Copy)", "@repr(C)", "pub struct " + ctx_type + " {"] + fields + ["}"]

        # --- @c_fn body ---
        nbytes = word_total * 8
        zeros = ", ".join(["0u64"] * word_total)
        body_lines = []
        body_lines.append(f'@c_fn("{body_symbol}")')
        body_lines.append(f"pub fn {opname}_body(ctx: Option<std.ffi.Ptr<u8>>) needs {{ {svc}, {RAISE_MEM_SVC} }} {{")
        body_lines.append("    let .Some(p) = ctx else { return }")
        body_lines.append("    if p.raw() == 0u64 { return }")
        body_lines.append(f"    let buf: [u64; {word_total}] = [{zeros}]")
        body_lines.append(f"    let _ = {RAISE_MEM_SVC}.copy_in(buf, p, std.ffi.CSize.from_u64({nbytes}u64))")
        idx = 0
        reconstruct = []
        forgets = []
        call_args = []
        if not is_class:
            reconstruct.append(f"        let obj = objc.Id.from_raw_unchecked<{marker_of(recv_cls)}>(buf[0])")
            forgets.append(f"        objc.Id.forget<{marker_of(recv_cls)}>(move obj)")
            call_args.append("obj")
            idx += 1
        else:
            pass  # cls let emitted below before the plain call
        refout_body = []
        for pname, bt, desc in descs[1:] if not is_class else descs:
            let_line, forget_line = body_reconstruct(pname, bt, desc, idx)
            reconstruct.append(let_line)
            if forget_line:
                forgets.append(forget_line)
            if pname in ref_out_names:
                call_args.append(f"mut {pname}")
                refout_body.append((pname, bt, desc, idx))
            else:
                call_args.append(pname)
            idx += word_count(desc)
        result_idx = word_total - 2
        error_idx = word_total - 1
        body_lines.append("    if buf[0] != 0u64 {" if not is_class else "    {")
        # NOTE: receiver word is buf[0] only for instance methods; for class
        # methods reconstructs start at 0. The guard above keys on word0 only
        # when a receiver exists; class-method bodies skip the guard shell by
        # using a bare block is invalid, so emit guard on first word generally:
        if is_class:
            body_lines[-1] = "    if true {"
        body_lines.extend(reconstruct)
        if is_class:
            body_lines.append(f"        let cls = {svc}.{cls_op_name(recv_cls)}()")
            call_args.insert(0, "cls")
        body_lines.append(f"        let err_slot = {RAISE_ERR_SLOT} {{ raw: 0u64 }}")
        body_lines.append(f"        let result = {svc}.{plain['bname']}({', '.join(call_args)}, mut err_slot)")
        if result_kind == "id":
            inner = result_marker[len("objc.Id<"):-1]
            body_lines.append("        let result_raw: u64 = match result {")
            body_lines.append("            .Some(id) => {")
            body_lines.append(f"                let r = objc.Id.raw_value<{inner}>(id)")
            body_lines.append(f"                objc.Id.forget<{inner}>(move id)")
            body_lines.append("                r")
            body_lines.append("            }")
            body_lines.append("            .None => 0u64")
            body_lines.append("        }")
            body_lines.append(f"        buf[{result_idx}] = result_raw")
        elif result_kind == "optid":
            inner = result_marker[len("objc.Id<"):-1] if result_marker.startswith("objc.Id<") else None
            if inner:
                body_lines.append("        let result_raw: u64 = match result {")
                body_lines.append("            .Some(id) => {")
                body_lines.append(f"                let r = objc.Id.raw_value<{inner}>(id)")
                body_lines.append(f"                objc.Id.forget<{inner}>(move id)")
                body_lines.append("                r")
                body_lines.append("            }")
                body_lines.append("            .None => 0u64")
                body_lines.append("        }")
            else:
                body_lines.append(f"        buf[{result_idx}] = {scalar_to_word_expr('result', wrapper_ret)}")
            body_lines.append(f"        buf[{result_idx}] = result_raw" if inner else "")
        elif result_kind == "scalar":
            body_lines.append(f"        buf[{result_idx}] = {scalar_to_word_expr('result', wrapper_ret)}")
        for _pn, _bt, _desc, _wi in refout_body:
            body_lines.append(f"        buf[{_wi}] = {wrapper_word_exprs(_pn, _bt, _desc)[0]}")
        body_lines.extend(forgets)
        body_lines.append(f"        buf[{error_idx}] = err_slot.raw")
        body_lines.append(f"        let _ = {RAISE_MEM_SVC}.copy_out(p, buf, std.ffi.CSize.from_u64({nbytes}u64))")
        body_lines.append("    }")
        body_lines.append("}")

        # --- wrapper ---
        wparams = []
        seen = {"obj"} if not is_class else {"cls"}
        if not is_class and not is_init:
            wparams.append(f"obj: objc.Id<{marker_of(recv_cls)}>")
        word_exprs = []
        if not is_class and not is_init:
            word_exprs.append(f"objc.Id.raw_value<{marker_of(recv_cls)}>(obj)")
        refout_wrap = []
        _widx = 1 if not is_class else 0
        for pname, bt, desc in (descs[1:] if not is_class else descs):
            base, nn, k = pname, pname, 2
            while nn in seen:
                nn = f"{base}_{k}"
                k += 1
            seen.add(nn)
            if pname in ref_out_names:
                wparams.append(f"mut {nn}: {bt}")
                refout_wrap.append((nn, bt, _widx))
            else:
                wparams.append(f"{nn}: {bt}")
            word_exprs.extend(wrapper_word_exprs(nn, bt, desc))
            _widx += word_count(desc)
        if is_init:
            word_exprs.insert(0, f"objc.Retained.raw_value<{marker_of(recv_cls)}>(alloc_handle)")
        ctx_fields = [f"w{i}: {expr}" for i, expr in enumerate(word_exprs)]
        ctx_fields += ["result_raw: 0u64", "error_raw: 0u64"]
        ret_clause = "" if wrapper_ret == "()" or wrapper_ret is None else f" -> {wrapper_ret}"
        wrap = []
        needs_list = []
        _needs = [svc, RAISE_HEAP_SVC, RAISE_MEM_SVC, "objc.TryRuntime", "objc.Runtime", "objc.AutoreleasePool", _str_svc, _err_svc, "std.Unsafe"]
        if is_init:
            _needs.append("objc.ObjcArc")
        for _s in _needs:
            if _s not in needs_list:
                needs_list.append(_s)
        wrap.append(f"pub fn {opname}({', '.join(wparams)}){ret_clause} needs {{ {', '.join(needs_list)} }} fails {{ objc.Exception }} {{")
        if not is_init:
            wrap.append(f"    let ctx = {ctx_type} {{ {', '.join(ctx_fields)} }}")
        wrap.append("    let out: Option<std.ffi.Ptr<u8>> = Option.None")
        wrap.append(f"    if {RAISE_HEAP_SVC}.alloc(mut out, std.ffi.CSize.from_u64(8u64), std.ffi.CSize.from_u64({nbytes}u64)) != 0i32 {{")
        wrap.append('        fail objc.Exception { name: "BloodRaiseHeapAlloc", reason: "posix_memalign failed" }')
        wrap.append("    }")
        wrap.append('    let Option.Some(at) = out else { fail objc.Exception { name: "BloodRaiseHeapAlloc", reason: "posix_memalign returned null" } }')
        wrap.append(f"    defer {RAISE_HEAP_SVC}.release(at)")
        if is_init:
            wrap.append(f"    let alloc_handle = {svc}.{blood_op_name(recv_cls, recv_cls.lower() + '_alloc')}({svc}.{cls_op_name(recv_cls)}())")
            wrap.append(f"    let ctx = {ctx_type} {{ {', '.join(ctx_fields)} }}")
        wrap.append(f"    std.ffi.MutPtr.from_raw<{ctx_type}>(at.raw()).write(ctx)")
        wrap.append(f"    if false {{ {opname}_body(Option.None) }}")
        if is_init:
            wrap.append("    let thrown: Option<objc.Exception> = try {")
            wrap.append(f"        objc.try_c_fn({svc}.{cb_bname}(), at.raw())?")
            wrap.append("        Option.None")
            wrap.append("    } catch {")
            wrap.append("        objc.Exception { name, reason } => Option.Some(objc.Exception { name, reason })")
            wrap.append("    }")
            wrap.append("    if thrown is .Some(exc) {")
            wrap.append(f"        objc.release<{marker_of(recv_cls)}>(move alloc_handle)")
            wrap.append("        fail exc")
            wrap.append("    }")
        else:
            wrap.append(f"    objc.try_c_fn({svc}.{cb_bname}(), at.raw())?")
        wrap.append(f"    let c = std.ffi.MutPtr.from_raw<{ctx_type}>(at.raw()).read()")
        wrap.append("    if c.error_raw != 0u64 {")
        if is_init:
            wrap.append(f"        objc.Retained.forget<{marker_of(recv_cls)}>(move alloc_handle)")
        wrap.append(f"        let err_id = objc.Id.from_raw_unchecked<{_err_marker}>(c.error_raw)")
        wrap.append(f"        let dom = {_err_svc}.{blood_op_name('NSError', 'nserror_domain')}(err_id)")
        wrap.append(f'        let ename = {_str_svc}.{blood_op_name("NSString", "nsstring_utf8_string")}(dom).to_str() ?? ""')
        wrap.append(f"        let desc = {_err_svc}.{blood_op_name('NSError', 'nserror_localized_description')}(err_id)")
        wrap.append(f'        let reason = {_str_svc}.{blood_op_name("NSString", "nsstring_utf8_string")}(desc).to_str() ?? ""')
        wrap.append("        objc.end_autoreleased<objc.NsString>(move dom)")
        wrap.append("        objc.end_autoreleased<objc.NsString>(move desc)")
        wrap.append(f"        objc.end_autoreleased<{_err_marker}>(move err_id)")
        wrap.append("        fail objc.Exception { name: ename, reason }")
        wrap.append("    }")
        for _nn, _bt, _wi in refout_wrap:
            _expr = f"{ENC_TYPE}.from_raw(c.w{_wi})" if _bt == ENC_TYPE \
                else word_to_scalar_expr(f"c.w{_wi}", _bt)
            wrap.append(f"    {_nn} = {_expr}")
        if is_init:
            wrap.append("    if c.result_raw == 0u64 {")
            wrap.append(f"        objc.Retained.forget<{marker_of(recv_cls)}>(move alloc_handle)")
            wrap.append('        fail objc.Exception { name: "BloodRaiseMissingResult", reason: "guarded init wrote no result" }')
            wrap.append("    }")
            wrap.append(f"    objc.Retained.forget<{marker_of(recv_cls)}>(move alloc_handle)")
            wrap.append(f"    objc.Retained.from_raw_unchecked<{marker_of(recv_cls)}>(c.result_raw)")
        elif result_kind == "id":
            inner = result_marker[len("objc.Id<"):-1]
            wrap.append("    if c.result_raw == 0u64 {")
            wrap.append('        fail objc.Exception { name: "BloodRaiseMissingResult", reason: "guarded call wrote no result" }')
            wrap.append("    }")
            wrap.append(f"    objc.Id.from_raw_unchecked<{inner}>(c.result_raw)")
        elif result_kind == "optid":
            if result_marker.startswith("objc.Id<"):
                inner = result_marker[len("objc.Id<"):-1]
                wrap.append(f"    if c.result_raw == 0u64 {{ Option.None }} else {{ Option.Some(objc.Id.from_raw_unchecked<{inner}>(c.result_raw)) }}")
            else:
                wrap.append(f"    {word_to_scalar_expr('c.result_raw', wrapper_ret)}")
        elif result_kind == "scalar":
            wrap.append(f"    {word_to_scalar_expr('c.result_raw', wrapper_ret)}")
        else:
            wrap.append("    ()")
        wrap.append("}")

        wrappers.extend(ctx_block)
        wrappers.append("")
        wrappers.extend(body_lines)
        wrappers.append("")
        wrappers.extend(wrap)
        wrappers.append("")
        coverage.append({"class": recv_cls, "method": name, "status": status_label.replace("emitted", "emitted-guarded"),
                         "selector": selector, "kind": "class" if is_class else "instance",
                         "defined_in": cls})
        return selector, opname

    def emit_variadic_bridge(e, recv_cls, status_label, opname_override=None):
        """ArrayView (`:count:`) methods via plain-extern C bridge (bridge.m).

        mbt-objc2 exposes the pointer+count selectors (`arrayWithObjects:count:`,
        `dictionaryWithObjects:forKeys:count:`, ...) as ArrayView params. Pure
        @objc ops cannot carry them (colon-count rule; a slice-of-Id param is
        likewise refused at access), so emit a plain extern op taking
        `@ptr <name>: [u64]` raw element words + trailing `count: u64`, backed
        by a generated C function forwarding to the `:count:` selector — the
        exact shape of mbt-objc2's pack bodies. Class bridges capture the
        class in C (like the pack's cached class_get), so they take no `cls`
        param; instance bridges take the receiver. Ownership mirrors
        emit_plain: class factories +0 (Id), init/new +1 (Retained).
        """
        cls, name = e["cls"], e["name"]
        if e["raises"]:
            raise Skip("variadic bridge: raise composition unsupported")
        if e["ret"].startswith("("):
            raise Skip("tuple return")
        opname = fit_ident(opname_override or f"{recv_cls.lower()}_{name}")  # BULK PROBE fit
        recv_marker = marker_of(recv_cls)
        if name.startswith("new_"):
            # alloc+init composite: no selector of its own; borrow the
            # sibling init's `:count:` selector and do alloc in C.
            want = "init" + name[3:]
            init_entry = next((x for x in by_class.get(cls, []) if x["name"] == want), None)
            if init_entry is None:
                raise Skip("variadic bridge: new_* without sibling init")
            selector, _ic, margs = selector_of(init_entry, mlink)
            mode = "new"
            is_class = True
        else:
            selector, is_class, margs = selector_of(e, mlink)
            mode = "instance" if not is_class else "class"
        av = [(n, t) for n, t in margs if t.startswith("ArrayView[")]
        if not av:
            raise Skip("variadic bridge: no ArrayView param")
        if len(av) != len(margs):
            raise Skip("variadic bridge: sibling params unsupported (phase-2)")
        elem_types = set()
        for _aname, atype in av:
            inner = atype[len("ArrayView["):-1].strip()
            try:
                et = map_type(inner, "param", e["bound"], e["bounds"])
            except Skip as sk:
                raise Skip(f"variadic bridge: element type: {sk.reason}")
            if not et.startswith("objc.Id<"):
                raise Skip(f"variadic bridge: non-Id element type {et}")
            elem_types.add(et)
        if len(elem_types) != 1:
            raise Skip("variadic bridge: mixed element types")
        if not selector.endswith("count:"):
            raise Skip("variadic bridge: selector not count-terminated")
        segs = selector[:-1].split(":")
        if len(segs) != len(av) + 1:
            raise Skip("variadic bridge: selector/param mismatch")
        # Return shape (mirrors emit_plain ownership rules).
        if mode == "new" or (is_init_name(name) and not is_class):
            blood_ret = f"objc.Retained<{recv_marker}>"
        else:
            try:
                blood_ret = map_type(e["ret"], "return", e["bound"], e["bounds"])
            except Skip as sk:
                raise Skip(f"variadic bridge: return: {sk.reason}")
            if not blood_ret.startswith("objc.Id<"):
                raise Skip(f"variadic bridge: non-Id return {blood_ret}")
        # Blood params: [obj] [@ptr arrays...] count
        plist = []
        seen = set()
        if mode == "instance":
            plist.append(f"obj: objc.Id<{recv_marker}>")
            seen.add("obj")
        cnames = []
        for aname, _atype in av:
            pname = sanitize_param(aname)
            nn, k = pname, 2
            while nn in seen:
                nn = f"{pname}_{k}"
                k += 1
            seen.add(nn)
            cnames.append(nn)
            plist.append(f"@ptr {nn}: [u64]")
        count_name, k = "count", 2
        while count_name in seen:
            count_name = f"count_{k}"
            k += 1
        plist.append(f"{count_name}: u64")
        # C bridge body: literal send to the `:count:` selector.
        parts = []
        for i, seg in enumerate(segs):
            val = f"(NSUInteger){count_name}" if i == len(segs) - 1 else cnames[i]
            parts.append(f"{seg}:{val}")
        send = " ".join(parts)
        sym = f"blood_{pkg_name}_{opname}"
        cparams = ", ".join(
            (["void *obj"] if mode == "instance" else [])
            + [f"void **{c}" for c in cnames]
            + [f"int64_t {count_name}"])
        if mode == "instance":
            body = f"return [(id)obj {send}];"  # BULK PROBE: (RecvCls *) breaks for protocol receivers
        elif mode == "new":
            body = f"return [[objc_getClass(\"{recv_cls}\") alloc] {send}];"  # BULK PROBE
        else:
            body = f"return [objc_getClass(\"{recv_cls}\") {send}];"  # BULK PROBE
        if sym not in bridge_syms:
            bridge_syms.add(sym)
            bridges.append(f"void *{sym}({cparams}) {{\n  {body}\n}}")
        add_symbol(sym)
        _vb_bname = register_op(svc_name(recv_cls), blood_op_name(recv_cls, opname), opname)
        services.setdefault(recv_cls, []).append(
            f'    fn {_vb_bname}({", ".join(plist)}) -> {blood_ret} = "{sym}";')
        scan = ([f"objc.Id<{recv_marker}>"] if mode == "instance" else []) + [blood_ret]
        for bt in scan:
            for mk in OWN_MARKERS:
                if mk in bt:
                    used_markers.add(mk)
        coverage.append({"class": recv_cls, "method": name,
                         "status": status_label.replace("emitted", "emitted-bridge"),
                         "selector": selector,
                         "kind": "instance" if mode == "instance" else "class",
                         "defined_in": cls})
        return selector, opname

    def emit_pack_bridge(e, recv_cls, status_label, opname_override=None):
        """Tuple-return / object-Out pack bridge (see module docstring)."""
        nonlocal bridge_need_encoding
        cls, name = e["cls"], e["name"]
        bound, bounds = e["bound"], e["bounds"]
        lanes = tuple_lanes(e["ret"])
        extras = lanes[1:] if lanes else []
        selector, is_class, margs = selector_of(e, mlink, extra=len(extras))
        # Tuple-lane placement is resolved below (after margs classification)
        # from the mbt-objc2 .m pack body via build_pack_index; the trailing
        # assumption + Range heuristic remain only as fallback (see there).
        _segs = selector.rstrip(":").split(":") if selector else []

        opname = fit_ident(opname_override or f"{recv_cls.lower()}_{name}")  # BULK PROBE fit
        struct_name = pascal_case(opname) + "Out"
        body_symbol = f"blood_{pkg_name}_{opname}_bridge"
        svc = bridge_svc_name(recv_cls)

        def classify_extra_lane(tok):
            t = tok.strip()
            core = strip_mod_prefix(t[:-1].strip() if t.endswith("?") else t)
            if core == "NSRange":
                return {"kind": "range"}
            if core.split(".")[-1] in ("UIEdgeInsets", "CGVector"):
                raise Skip(f"bridge: tuple lane {tok} by-value record out lane unsupported")
            sbt = bridge_scalar_blood_type(core)
            if sbt is not None:
                return {"kind": "scalar", "bt": sbt, "token": core}
            if core in CLASS_MARKER or core in BULK_CLASS_TOKENS:
                return {"kind": "obj", "marker": marker_of(core), "ctype": core}
            try:
                bt = map_type(core, "return", bound, bounds)
            except Skip as sk:
                raise Skip(f"bridge: tuple lane {tok}: {sk.reason}")
            if bt.startswith("objc.Id<"):
                return {"kind": "obj", "marker": bt[len("objc.Id<"):-1], "ctype": core}
            if bt == "NsRange":
                return {"kind": "range"}
            raise Skip(f"bridge: tuple lane {tok} (blood type {bt})")

        def scalar_from_word(word, bt):
            if bt == ENC_TYPE:
                return f"{ENC_TYPE}.from_raw({word})"
            return word_to_scalar_expr(word, bt)

        # --- classify params (normal params + in-place object/scalar outs) ---
        wparams = []
        word_plan = []
        out_lanes = []
        send_args = []  # ("val", pname) | ("out", lane_index), ObjC order
        seen_names = {"obj"} if not is_class else {"cls"}

        def dedup(pname):
            base, nn, k = pname, pname, 2
            while nn in seen_names:
                nn = f"{base}_{k}"
                k += 1
            seen_names.add(nn)
            return nn

        for aname, atype_raw in margs:
            atype = atype_raw.split(" = ")[0].strip()
            pname = dedup(sanitize_param(aname))
            inner = out_token_inner(atype)
            if inner is not None:
                inner = strip_mod_prefix(inner)
                if inner.split(".")[-1] in ("UIEdgeInsets", "CGVector"):
                    raise Skip(f"bridge: by-value record out param {atype} unsupported")
                sbt = bridge_scalar_blood_type(inner)
                if sbt is not None:
                    send_args.append(("out", len(out_lanes)))
                    out_lanes.append({"kind": "scalar", "bt": sbt, "token": inner})
                    continue
                if inner in CLASS_MARKER or inner in BULK_CLASS_TOKENS:
                    send_args.append(("out", len(out_lanes)))
                    out_lanes.append({"kind": "obj", "marker": marker_of(inner), "ctype": inner})
                    continue
                raise Skip(f"bridge: unmapped out param {atype}")
            if atype == "Bytes" or atype == "String" or atype.startswith("["):
                raise Skip(f"bridge: unsupported param {atype}")
            if "->" in atype and atype.strip().startswith("("):
                raise Skip(f"bridge: block param {atype}")
            if atype.startswith("@Objc2Runtime.Block"):
                raise Skip(f"bridge: raw Block param {atype}")
            bt = map_type(atype, "param", bound, bounds)
            if bt == "NsEdgeInsets":
                raise Skip("bridge: NSEdgeInsets param has no Foundation-only C type")
            desc = ctx_words_for(bt)[0]
            prefix = "move " if bt in RECORD_TYPES or bt.startswith("Option<objc.Id<") else ""
            wparams.append((pname, bt, prefix))
            send_args.append(("val", pname))
            nw = word_count(desc)
            if desc[0] == "range":
                wnames = [f"{pname}_location", f"{pname}_length"]
            elif nw > 1:
                wnames = [f"{pname}_{j}" for j in range(nw)]
            else:
                wnames = [pname]
            word_plan.append({"pname": pname, "bt": bt, "token": atype, "desc": desc, "words": wnames})
            if bt == "NsRange":
                nonlocal_nsrange_set()
            if bt == "UiEdgeInsets":
                nonlocal_uiedge_set()
            if bt == "CgVector":
                nonlocal_cgvector_set()

        extra_lanes = [classify_extra_lane(tok) for tok in extras]

        def _pack_extra_positions():
            """Selector-slot index per tuple extra lane, from the .m pack body.

            Validates the pack body's classified send args against the
            MoonBit margs sequence (out_slot <-> object-Out, ptr_arg <->
            val/scalar-Out, tuple locals <-> extras partitioned by lane
            shape: range=2 consecutive lanes, scalar=1 lane, obj=stash).
            Returns None when placement cannot be proven from the .m.
            """
            pk = None
            for _s in list(dict.fromkeys(e.get("called_syms", []) + e.get("extern_syms", []))):
                _cand = pack_index.get(_s)
                if _cand and _cand["selector"] == selector:
                    pk = _cand
                    break
            if pk is None or pk["slots"] is None:
                return None
            if pk["send_n"] != selector.count(":") + 2:
                return None
            slots = pk["slots"]
            if len(slots) != selector.count(":"):
                return None
            mk = []
            for _an, _at in margs:
                _inner = out_token_inner(_at.split(" = ")[0].strip())
                if _inner is not None:
                    _inner = strip_mod_prefix(_inner)
                if _inner is not None and bridge_scalar_blood_type(_inner) is not None:
                    mk.append("out_scalar")
                elif _inner is not None and (_inner in CLASS_MARKER or _inner in BULK_CLASS_TOKENS):
                    mk.append("out_obj")
                elif _inner is not None:
                    mk.append("out_unmapped")
                else:
                    mk.append("val")
            tuple_slots = []
            mi = 0
            for pos, slot in enumerate(slots):
                if slot["kind"] == "tuple_local":
                    tuple_slots.append((pos, slot))
                    continue
                if mi >= len(mk):
                    return None
                want, mi = mk[mi], mi + 1
                if slot["kind"] == "out_slot":
                    if want != "out_obj":
                        return None
                elif slot["kind"] == "ptr_arg":
                    if want not in ("val", "out_scalar"):
                        return None
                else:
                    return None
            if mi != len(mk) or len(tuple_slots) != len(extra_lanes):
                return None
            positions = [None] * len(extra_lanes)
            for kind in ("range", "scalar", "obj"):
                idxs = [j for j, ln in enumerate(extra_lanes) if ln["kind"] == kind]
                if kind == "range":
                    locs = [(p, s) for p, s in tuple_slots if len(s["lanes"]) == 2 and s["stash"] is None]
                    locs.sort(key=lambda ps: ps[1]["lanes"][0])
                    keys = [s["lanes"][0] for _p, s in locs]
                    if len(locs) != len(idxs) or len(set(keys)) != len(keys) \
                            or any(s["lanes"][1] != s["lanes"][0] + 1 for _p, s in locs):
                        return None
                elif kind == "scalar":
                    locs = [(p, s) for p, s in tuple_slots if len(s["lanes"]) == 1 and s["stash"] is None]
                    locs.sort(key=lambda ps: ps[1]["lanes"][0])
                    keys = [s["lanes"][0] for _p, s in locs]
                    if len(locs) != len(idxs) or len(set(keys)) != len(keys):
                        return None
                else:
                    locs = [(p, s) for p, s in tuple_slots if not s["lanes"] and s["stash"] is not None]
                    locs.sort(key=lambda ps: ps[1]["stash"])
                    keys = [s["stash"] for _p, s in locs]
                    if len(locs) != len(idxs) or len(set(keys)) != len(keys):
                        return None
                for t, j in enumerate(idxs):
                    positions[j] = locs[t][0]
            if any(p is None for p in positions):
                return None
            return positions

        extra_positions = _pack_extra_positions()
        if extra_positions is None:
            # Fallback: trailing assumption, gated by the probed heuristic
            # (explicit record params + >=2 `Range`-suffixed segments means
            # a mid-selector out-pointer is likely; stay honest and skip).
            if extras and any(t in RECORD_TYPES or t == "NSRange" for _, t in e["params"]) \
                    and sum(1 for sg in _segs if sg.endswith("Range")) >= 2:
                raise Skip("pack bridge: mid-selector out lane unsupported (phase-2 placement)")
            extra_positions = [len(send_args) + j for j in range(len(extra_lanes))]
        _base_out = len(out_lanes)
        out_lanes.extend(extra_lanes)
        _merged, _mi = [], 0
        _posmap = {p: j for j, p in enumerate(extra_positions)}
        for _i in range(len(send_args) + len(extra_lanes)):
            if _i in _posmap:
                _merged.append(("out", _base_out + _posmap[_i]))
            else:
                _merged.append(send_args[_mi])
                _mi += 1
        send_args = _merged
        if selector.count(":") != len(send_args):
            raise Skip(f"bridge: selector {selector} arity != planned args {len(send_args)}")

        # --- primary return ---
        primary_tok = (lanes[0] if lanes else e["ret"]).strip()
        primary_kind, primary_bt, primary_marker = "scalar", None, None
        if primary_tok == "Unit":
            primary_kind = "unit"
        elif primary_tok == "Bytes":
            raise Skip("bridge: Bytes primary return")
        else:
            try:
                bt = map_type(primary_tok, "return", bound, bounds)
            except Skip as sk:
                raise Skip(f"bridge: primary return: {sk.reason}")
            if bt in RECORD_TYPES or bt == "NsOperatingSystemVersion":
                raise Skip("bridge: record primary return cannot cross as one word")
            if bt.startswith("Option<objc.Id<"):
                primary_kind, primary_marker = "optid", bt[len("Option<objc.Id<"):-2]
            elif bt.startswith("objc.Id<"):
                primary_kind, primary_marker = "optid", bt[len("objc.Id<"):-1]
            else:
                primary_kind = "scalar"
            primary_bt = bt
        for lane in out_lanes:
            if lane.get("bt") == ENC_TYPE:
                bridge_need_encoding = True
        if primary_bt == ENC_TYPE:
            bridge_need_encoding = True

        # --- Blood component types / exprs ---
        def optid_expr(word, marker):
            return (f"if {word} == 0u64 {{ Option.None }} else "
                    f"{{ Option.Some(objc.Id.from_raw_unchecked<{marker}>({word})) }}")

        components = []  # (blood_type, expr)
        if primary_kind == "scalar":
            components.append((primary_bt, scalar_from_word("primary_raw", primary_bt)))
        elif primary_kind == "optid":
            components.append((f"Option<objc.Id<{primary_marker}>>", optid_expr("primary_raw", primary_marker)))
        for i, lane in enumerate(out_lanes):
            if lane["kind"] == "obj":
                components.append((f"Option<objc.Id<{lane['marker']}>>", optid_expr(f"out.o{i}_raw", lane["marker"])))
            elif lane["kind"] == "scalar":
                components.append((lane["bt"], scalar_from_word(f"out.o{i}", lane["bt"])))
            else:
                nonlocal_nsrange_set()
                components.append(("NsRange", f"NsRange {{ location: out.o{i}_location, length: out.o{i}_length }}"))
        if not components:
            raise Skip("bridge: no return lanes")
        if len(components) > 1 and components[0][0].startswith("Option<objc.Id<"):
            # True tuple returns (extra lanes present): rotate the primary
            # lane last. This was originally added for a probed Blood
            # tuple-parser drop of a generic level when the first element
            # is Option<Id<...>> (NSAttributedString
            # attributeAtIndex:effectiveRange:); the rotation is retained
            # verbatim so previously emitted bridges stay byte-identical
            # (return order differs from MoonBit's (primary, lanes...)
            # for these ops only).
            # Out-param-only bridges (no tuple extras, incl. Unit primaries
            # whose first lane is an object Out) are emitted in natural
            # order (primary-or-first-Out first, then out lanes in param
            # order): round6 hand-probes on blood 0.0.19 show a wrapper
            # returning (Option<objc.Id<T>>, ...) — with `>>` and `> >`,
            # 2- and 3-lane, and an if-expr first element — checks, and
            # `move res.0` matches at the written marker type, i.e. no
            # generic level is dropped. All validation above (selector
            # arity, pack placement, Ref eligibility) has already passed
            # at this point, exactly as for the rotated case.
            if extras:
                components = components[1:] + components[:1]

        # --- C types / locals ---
        def c_word_decl(name, desc_kind):
            if desc_kind in ("id", "optid", "cls"):
                return f"void *{name}"
            return f"uint64_t {name}"

        def c_local(entry):
            k, w, a = entry["desc"][0], entry["words"], f"a_{entry['pname']}"
            bt, tok = entry["bt"], entry["token"]
            if k in ("id", "optid"):
                return f"id {a} = (id){w[0]};"
            if k == "cls":
                return f"Class {a} = (Class)(uintptr_t){w[0]};"
            if k == "sel":
                return f"SEL {a} = (SEL)(uintptr_t){w[0]};"
            if k == "range":
                return f"NSRange {a} = NSMakeRange((NSUInteger){w[0]}, (NSUInteger){w[1]});"
            if k == "cgpoint":
                bridge_c_helpers.add("bits_f64")
                return f"CGPoint {a} = {{(CGFloat)blood_bits_f64({w[0]}), (CGFloat)blood_bits_f64({w[1]})}};"
            if k == "cgsize":
                bridge_c_helpers.add("bits_f64")
                return f"CGSize {a} = {{(CGFloat)blood_bits_f64({w[0]}), (CGFloat)blood_bits_f64({w[1]})}};"
            if k == "uiedge":
                bridge_c_helpers.add("bits_f64")
                return f"UIEdgeInsets {a} = {{(CGFloat)blood_bits_f64({w[0]}), (CGFloat)blood_bits_f64({w[1]}), (CGFloat)blood_bits_f64({w[2]}), (CGFloat)blood_bits_f64({w[3]})}};"
            if k == "cgvector":
                bridge_c_helpers.add("bits_f64")
                return f"CGVector {a} = {{(CGFloat)blood_bits_f64({w[0]}), (CGFloat)blood_bits_f64({w[1]})}};"
            if k == "nsosversion":
                return (f"NSOperatingSystemVersion {a} = {{.majorVersion = (NSInteger)(int64_t){w[0]}, "
                        f".minorVersion = (NSInteger)(int64_t){w[1]}, .patchVersion = (NSInteger)(int64_t){w[2]}}};")
            if bt == "bool":
                return f"BOOL {a} = (BOOL)({w[0]} != 0);"
            if bt == "f64":
                bridge_c_helpers.add("bits_f64")
                return f"double {a} = blood_bits_f64({w[0]});"
            if bt == "f32":
                bridge_c_helpers.add("bits_f32")
                return f"float {a} = blood_bits_f32({w[0]});"
            ct = c_scalar_type(tok, bt) or "uint64_t"
            return f"{ct} {a} = ({ct}){w[0]};"

        def c_out_local(i, lane):
            o = f"o{i}_local"
            if lane["kind"] == "obj":
                # Protocol types are not declared as classes; `id<P>` is the
                # valid spelling (no such lanes in Foundation bridges).
                if lane["ctype"] in BULK_PROTOCOL_TOKENS:
                    return f"id<{lane['ctype']}> {o} = nil;"
                return f"{lane['ctype']} *{o} = nil;"
            if lane["kind"] == "range":
                return f"NSRange {o} = NSMakeRange(0, 0);"
            bt = lane["bt"]
            if bt == "bool":
                return f"BOOL {o} = NO;"
            if bt == "f64":
                return f"double {o} = 0.0;"
            if bt == "f32":
                return f"float {o} = 0.0f;"
            if bt == ENC_TYPE:
                return f"NSStringEncoding {o} = 0;"
            if bt in ("i64", "i32", "i16", "i8"):
                return f"int64_t {o} = 0;"
            return f"uint64_t {o} = 0;"

        def c_out_assign(i, lane):
            o = f"o{i}_local"
            if lane["kind"] == "obj":
                return f"out->o{i}_raw = (__bridge void *){o};"
            if lane["kind"] == "range":
                return (f"out->o{i}_location = (uint64_t){o}.location;\n"
                        f"    out->o{i}_length = (uint64_t){o}.length;")
            bt = lane["bt"]
            if bt == "bool":
                return f"out->o{i} = {o} ? 1u : 0u;"
            if bt == "f64":
                bridge_c_helpers.add("f64_bits")
                return f"out->o{i} = blood_f64_bits({o});"
            if bt == "f32":
                bridge_c_helpers.add("f32_bits")
                return f"out->o{i} = (uint64_t)blood_f32_bits({o});"
            return f"out->o{i} = (uint64_t){o};"

        segs = selector.rstrip(":").split(":") if selector else []
        send_parts = []
        for (kind, val), seg in zip(send_args, segs):
            arg = f"a_{val}" if kind == "val" else f"&o{val}_local"
            send_parts.append(f"{seg}:{arg}")
        # Protocol receivers (AppKit delegates/clients) are not class types:
        # `(P *)obj` is invalid C, `(id<P>)obj` is the valid cast. No
        # Foundation bridge receiver is a protocol, so this is inert there.
        if is_class:
            recv = f"[{recv_cls} "
        elif recv_cls in BULK_PROTOCOL_TOKENS:
            recv = f"[(id<{recv_cls}>)obj "
        else:
            recv = f"[({recv_cls} *)obj "
        send_expr = recv + " ".join(send_parts) + "]"

        # --- C out struct typedef + fn ---
        c_fields, zero_lines = [], []
        for i, lane in enumerate(out_lanes):
            if lane["kind"] == "obj":
                c_fields.append(f"  void *o{i}_raw;")
                zero_lines.append(f"  out->o{i}_raw = NULL;")
            elif lane["kind"] == "range":
                c_fields.append(f"  uint64_t o{i}_location;")
                c_fields.append(f"  uint64_t o{i}_length;")
                zero_lines.append(f"  out->o{i}_location = 0;")
                zero_lines.append(f"  out->o{i}_length = 0;")
            else:
                c_fields.append(f"  uint64_t o{i};")
                zero_lines.append(f"  out->o{i} = 0;")
        bridge_c_structs[opname] = (
            f"typedef struct {{\n" + "\n".join(c_fields) + f"\n}} Blood{struct_name};")
        c_params = []
        if not is_class:
            c_params.append("void *obj")
        for entry in word_plan:
            for wn in entry["words"]:
                c_params.append(c_word_decl(wn, entry["desc"][0]))
        c_params.append(f"Blood{struct_name} *out")
        c_body = [f"uint64_t {body_symbol}({', '.join(c_params)}) {{"]
        c_body.extend(zero_lines)
        c_body.append("  @try {")
        for entry in word_plan:
            c_body.append(f"    {c_local(entry)}")
        for i, lane in enumerate(out_lanes):
            c_body.append(f"    {c_out_local(i, lane)}")
        if primary_kind == "unit":
            c_body.append(f"    (void){send_expr};")
        elif primary_kind == "optid":
            c_body.append(f"    id ret_primary = {send_expr};")
        else:
            pcount = c_scalar_type(primary_tok, primary_bt) or "uint64_t"
            c_body.append(f"    {pcount} ret_primary = {send_expr};")
        for i, lane in enumerate(out_lanes):
            c_body.append(f"    {c_out_assign(i, lane)}")
        if primary_kind == "unit":
            c_body.append("    return 0;")
        elif primary_kind == "optid":
            c_body.append("    return (uint64_t)(uintptr_t)(__bridge void *)ret_primary;")
        elif primary_bt == "bool":
            c_body.append("    return ret_primary ? 1u : 0u;")
        elif primary_bt == "f64":
            bridge_c_helpers.add("f64_bits")
            c_body.append("    return blood_f64_bits(ret_primary);")
        elif primary_bt == "f32":
            bridge_c_helpers.add("f32_bits")
            c_body.append("    return (uint64_t)blood_f32_bits(ret_primary);")
        else:
            c_body.append("    return (uint64_t)ret_primary;")
        c_body.append("  } @catch (NSException *exception) {")
        c_body.append("    (void)exception;")
        c_body.append("    return 0;")
        c_body.append("  }")
        c_body.append("}")
        bridge_c_fns.append("\n".join(c_body))

        # --- Blood out struct ---
        b_fields = []
        for i, lane in enumerate(out_lanes):
            if lane["kind"] == "obj":
                b_fields.append(f"    pub o{i}_raw: u64,")
            elif lane["kind"] == "range":
                b_fields.append(f"    pub o{i}_location: u64,")
                b_fields.append(f"    pub o{i}_length: u64,")
            else:
                b_fields.append(f"    pub o{i}: u64,")
        bridge_structs.extend([
            "@derive(Copy)", "@repr(C)", f"pub struct {struct_name} {{",
            *b_fields, "}", "",
        ])

        # --- Blood bridge extern op ---
        extern_params = []
        if not is_class:
            extern_params.append("obj_raw: u64")
        for entry in word_plan:
            for wn in entry["words"]:
                extern_params.append(f"{wn}: u64")
        extern_params.append(f"mut out: {struct_name}")
        _pb_bname = register_op(svc, blood_op_name(recv_cls, opname + "_bridge"), opname + "_bridge")
        bridge_services.setdefault(recv_cls, []).append(
            f'    fn {_pb_bname}({", ".join(extern_params)}) -> u64 = "{body_symbol}";')
        add_symbol(body_symbol)

        # --- Blood wrapper ---
        wlist = []
        if not is_class:
            wlist.append(f"obj: objc.Id<{marker_of(recv_cls)}>")
        for pname, bt, pfx in wparams:
            wlist.append(f"{pfx}{pname}: {bt}")
        if len(components) == 1:
            ret_clause = f" -> {components[0][0]}"
            tail = components[0][1]
        else:
            ret_clause = " -> (" + ", ".join(ct.replace(">>", "> >") for ct, _ in components) + ")"
            tail = "(" + ", ".join(ex for _, ex in components) + ")"
        word_exprs = []
        if not is_class:
            word_exprs.append(f"objc.Id.raw_value<{marker_of(recv_cls)}>(obj)")
        for entry in word_plan:
            if entry["desc"][0] == "optid":
                marker = entry["desc"][1]
                word_exprs.append(
                    f"match move {entry['pname']} {{ .Some(id) => {{ let r = objc.Id.raw_value<{marker}>(id); "
                    f"objc.Id.forget<{marker}>(move id); r }}, .None => 0u64 }}")
            else:
                word_exprs.extend(wrapper_word_exprs(entry["pname"], entry["bt"], entry["desc"]))
        zero_fields = []
        for i, lane in enumerate(out_lanes):
            if lane["kind"] == "obj":
                zero_fields.append(f"o{i}_raw: 0u64")
            elif lane["kind"] == "range":
                zero_fields.append(f"o{i}_location: 0u64")
                zero_fields.append(f"o{i}_length: 0u64")
            else:
                zero_fields.append(f"o{i}: 0u64")
        bridge_wrappers.append(f"pub fn {opname}({', '.join(wlist)}){ret_clause} needs {{ {svc} }} {{")
        bridge_wrappers.append(f"    let out = {struct_name} {{ {', '.join(zero_fields)} }}")
        if primary_kind == "unit":
            bridge_wrappers.append(f"    let _ = {svc}.{_pb_bname}({', '.join(word_exprs)}, mut out)")
        else:
            bridge_wrappers.append(f"    let primary_raw = {svc}.{_pb_bname}({', '.join(word_exprs)}, mut out)")
        bridge_wrappers.append(f"    {tail}")
        bridge_wrappers.append("}")
        bridge_wrappers.append("")

        for bt in [bt for _, bt, _ in wparams] + [ct for ct, _ in components]:
            for mk in OWN_MARKERS:
                if mk in bt:
                    used_markers.add(mk)
        coverage.append({"class": recv_cls, "method": name,
                         "status": status_label.replace("emitted", "emitted-bridge", 1),
                         "selector": selector, "kind": "class" if is_class else "instance",
                         "defined_in": cls, "bridge": {"symbol": body_symbol, "out_struct": struct_name}})
        return selector, opname

    def emit(e, recv_cls, status_label, opname_override=None):
        if e["raises"] and not ("NSString" in classes and "NSError" in classes):
            # ROUND4: trampolines reference GenNSString/GenNSError, which
            # live in the foundation package. Allow when this package deps
            # foundation (appkit spec does); emit_raise qualifies the refs.
            if "foundation" not in (spec.get("package") or {}).get("deps", []):
                raise Skip("raise: trampoline needs GenNSString/GenNSError in same package (bulk probe deferral)")
        if e["raises"]:
            return emit_raise(e, recv_cls, status_label, opname_override)
        cls, name = e["cls"], e["name"]
        # A prefix alone is not enough: `fromValue` is a real property.
        if name in HELPER_NAMES or (name.startswith(HELPER_PREFIXES) and not e.get("body_selector")):
            raise Skip("helper (generated boilerplate)")
        if name.endswith("_raw"):
            raise Skip("raw form (high-level form emitted instead)")
        if name.startswith("on_") and any("ClassDecl" in ty for _, ty in e["params"]):
            # BULK PROBE: protocol-conformance builder API (decl.conform(...).
            # with_methods(m.add_id("selector", ...))) — not a selector send;
            # 2670 such entries in AppKit bulk, previously "selector unconfirmed".
            raise Skip("protocol conformance builder (on_* ClassDecl API, not a selector send)")
        if (name.endswith("_available") and e["ret"] == "Bool"
                and (not e["params"] or e["params"][0][0] != "self")):
            raise Skip("os_available helper (not an ObjC selector)")
        # An explicit return type wins over the tuple heuristic (CAFrameRateRange
        # is a by-value struct that mbt-objc2 spells as a tuple).
        typed_ret = f"{cls}::{name}" in ret_over
        if bridge_enabled and not typed_ret and is_bridge_candidate(e):
            return emit_pack_bridge(e, recv_cls, status_label, opname_override)
        if e["ret"].startswith("(") and not typed_ret:
            raise Skip("tuple return")
        if any(t.startswith("ArrayView[") for _, t in e["params"]):
            return emit_variadic_bridge(e, recv_cls, status_label, opname_override)
        if name.startswith("new_"):
            raise Skip("new_* MoonBit convenience (alloc+init wrapper, not an ObjC selector)")
        info = emit_plain(e, recv_cls, opname_override=opname_override)
        coverage.append({"class": recv_cls, "method": name, "status": status_label,
                         "selector": info["selector"], "kind": "class" if info["is_class"] else "instance",
                         "defined_in": cls})
        return info["selector"], info["opname"]

    def emit_subclasses():
        """Emit custom ObjC subclasses (delegate pattern) from spec["subclasses"].

        Per subclass: marker (already registered), a Gen{Cls} extern service
        (alloc/new/init + one @objc op per method, typed Id<Marker>, plus
        @c_symbol IMP handles), a Gen{Cls}Spy extern service over C globals
        (subclass_bridge.m), priv ivar-lookup helpers, @c_fn IMP bodies that
        `provide` their extern services fresh per call, a class accessor, an
        idempotent Result-returning register fn, and a new_registered helper.
        Returns (blood_lines, c_text_or_None).
        """
        all_lines = []
        c_chunks = []
        need_super_helpers = []
        for sub in subclasses_spec:
            cls_name = sub["class"]
            lower = cls_name.lower()
            marker = CLASS_MARKER[cls_name]
            super_name = sub["superclass"]
            svc = svc_name(cls_name)
            spy_svc = spy_svc_name(cls_name)
            alloc_bname = register_op(svc, blood_op_name(cls_name, f"{lower}_alloc"), f"{lower}_alloc")
            new_bname = register_op(svc, blood_op_name(cls_name, f"{lower}_new"), f"{lower}_new")
            init_bname = register_op(svc, blood_op_name(cls_name, f"{lower}_init"), f"{lower}_init")
            ivars = {v["name"]: v["type"] for v in sub.get("ivars", [])}
            emit_dealloc = bool(sub.get("emit_dealloc", False))
            # Owning ivars = every store_object_arg_to_ivar target (spec order, deduped);
            # the emitted dealloc releases exactly these slots.
            owning_ivars = []
            for _m in sub["methods"]:
                if _m["imp_shape"] == "store_object_arg_to_ivar" and _m["ivar"] not in owning_ivars:
                    owning_ivars.append(_m["ivar"])
            dealloc_imp_fn = f"{lower}_dealloc_imp"
            dealloc_imp_sym = f"blood_{pkg_name}_{lower}_dealloc_imp"
            super_dealloc_sym = f"blood_{pkg_name}_{lower}_super_dealloc"
            add_symbol(cls_name)
            add_symbol(super_name)
            methods = []
            for m in sub["methods"]:
                slug = selector_to_snake(m["selector"])
                opname = fit_ident(f"{lower}_{slug}")
                methods.append({
                    "spec": m, "slug": slug, "opname": opname,
                    "bname": register_op(svc, blood_op_name(cls_name, opname), opname),
                    "cb_bname": register_op(svc, blood_op_name(cls_name, opname + "_imp_cb"), opname + "_imp_cb"),
                    "imp_fn": f"{opname}_imp",
                    "imp_sym": f"blood_{pkg_name}_{opname}_imp",
                })

            def imp_params(mm):
                parts = ["this: std.ffi.Ptr<u8>", "cmd: objc.ObjcSel"]
                for p in mm.get("params", []):
                    parts.append(f"{p['name']}: {'u64' if p['type'] == 'u64' else 'std.ffi.Ptr<u8>'}")
                return ", ".join(parts)

            def imp_sig(mm):
                parts = ["std.ffi.Ptr<u8>", "objc.ObjcSel"]
                for p in mm.get("params", []):
                    parts.append("u64" if p["type"] == "u64" else "std.ffi.Ptr<u8>")
                if mm["result"] in ("NSString", "id"):
                    ret = "std.ffi.Ptr<u8>"
                elif mm["result"] == "u64":
                    ret = "u64"
                else:
                    ret = "()"
                return f"fn({', '.join(parts)}) -> {ret}"

            def imp_ret_clause(mm):
                if mm["result"] in ("NSString", "id"):
                    return " -> std.ffi.Ptr<u8>"
                if mm["result"] == "u64":
                    return " -> u64"
                return ""

            def method_types(mm):
                out = SUBCLASS_RESULT_TYPES[mm["result"]][1] + "@:"
                for p in mm.get("params", []):
                    out += SUBCLASS_PARAM_TYPES[p["type"]][1]
                return out

            # --- service with typed ops + IMP handles ---
            lines = []
            lines.append(f"/// Custom subclass `{cls_name}` (superclass `{super_name}`) generated from spec `subclasses`.")
            lines.append("/// Registration is explicit and idempotent: call the `*_register()` fn once (main thread)")
            lines.append("/// before any op; it guards on a C-global spy flag plus `objc_getClass`.")
            lines.append(f"pub extern service {svc} {{")
            lines.append('    @objc("alloc")')
            lines.append(f"    fn {alloc_bname}(cls: objc.ObjcClass) -> objc.Retained<{marker}>;")
            lines.append('    @objc("new")')
            lines.append(f"    fn {new_bname}(cls: objc.ObjcClass) -> objc.Retained<{marker}>;")
            lines.append('    @objc("init")')
            lines.append(f"    fn {init_bname}(obj: objc.Id<{marker}>) -> objc.Retained<{marker}>;")
            add_symbol("alloc")
            add_symbol("new")
            add_symbol("init")
            for md in methods:
                m = md["spec"]
                bp = [(p["name"], SUBCLASS_PARAM_TYPES[p["type"]][0], "") for p in m.get("params", [])]
                plist = fmt_params(bp, ("obj", f"obj: objc.Id<{marker}>"))
                bt = SUBCLASS_RESULT_TYPES[m["result"]][0]
                ret_clause = "" if bt is None else f" -> {bt}"
                lines.append(f'    @objc("{m["selector"]}")')
                lines.append(f"    fn {md['bname']}({', '.join(plist)}){ret_clause};")
                lines.append(f'    @c_symbol("{md["imp_sym"]}")')
                lines.append(f"    fn {md['cb_bname']}() -> std.ffi.CFn<{imp_sig(m)}>;")
                add_symbol(m["selector"])
                add_symbol(md["imp_sym"])
                coverage.append({"class": cls_name, "method": m["selector"], "status": "emitted-subclass",
                                 "selector": m["selector"], "kind": "instance",
                                 "defined_in": cls_name + "(subclass)"})
            if emit_dealloc:
                # No @objc("dealloc") op on purpose: manual sends would double-free.
                # Dealloc is driven only by the refcount-zero runtime path.
                dealloc_cb_bname = register_op(svc, blood_op_name(cls_name, dealloc_imp_fn + "_cb"), dealloc_imp_fn + "_cb")
                lines.append(f'    @c_symbol("{dealloc_imp_sym}")')
                lines.append(f"    fn {dealloc_cb_bname}() -> std.ffi.CFn<fn(std.ffi.Ptr<u8>, objc.ObjcSel) -> ()>;")
                add_symbol(dealloc_imp_sym)
                coverage.append({"class": cls_name, "method": "dealloc", "status": "emitted-subclass-dealloc",
                                 "selector": "dealloc", "kind": "instance",
                                 "defined_in": cls_name + "(subclass)"})
            lines.append("}")
            lines.append("")

            # --- spy service over C globals (subclass_bridge.m) ---
            flag_sym = f"blood_{pkg_name}_{lower}_registered_flag"
            record_methods = [md for md in methods if md["spec"]["imp_shape"] == "record_object_arg_spy"]
            spy_lines = [f"pub extern service {spy_svc} {{"]
            flag_bname = register_op(spy_svc, blood_op_name(cls_name, f"{lower}_registered_flag"), f"{lower}_registered_flag")
            flag_set_bname = register_op(spy_svc, blood_op_name(cls_name, f"{lower}_registered_flag_set"), f"{lower}_registered_flag_set")
            spy_lines.append(f'    fn {flag_bname}() -> u64 = "{flag_sym}";')
            spy_lines.append(f'    fn {flag_set_bname}(v: u64) = "{flag_sym}_set";')
            add_symbol(flag_sym)
            add_symbol(flag_sym + "_set")
            c_lines = [
                f"static uint64_t {flag_sym}_v = 0;",
                f"uint64_t {flag_sym}(void) {{ return {flag_sym}_v; }}",
                f"void {flag_sym}_set(uint64_t v) {{ {flag_sym}_v = v; }}",
            ]
            for md in record_methods:
                base = f"blood_{pkg_name}_{md['opname']}"
                md["spy_bnames"] = {sfx: register_op(spy_svc, blood_op_name(cls_name, md["opname"] + sfx), md["opname"] + sfx)
                                    for sfx in ("_count", "_count_inc", "_last_arg", "_last_arg_set")}
                spy_lines.append(f'    fn {md["spy_bnames"]["_count"]}() -> u64 = "{base}_count";')
                spy_lines.append(f'    fn {md["spy_bnames"]["_count_inc"]}() = "{base}_count_inc";')
                spy_lines.append(f'    fn {md["spy_bnames"]["_last_arg"]}() -> u64 = "{base}_last_arg";')
                spy_lines.append(f'    fn {md["spy_bnames"]["_last_arg_set"]}(v: u64) = "{base}_last_arg_set";')
                for suffix in ("_count", "_count_inc", "_last_arg", "_last_arg_set"):
                    add_symbol(base + suffix)
                c_lines += [
                    f"static uint64_t {base}_count_v = 0;",
                    f"uint64_t {base}_count(void) {{ return {base}_count_v; }}",
                    f"void {base}_count_inc(void) {{ {base}_count_v += 1; }}",
                    f"static uint64_t {base}_last_arg_v = 0;",
                    f"uint64_t {base}_last_arg(void) {{ return {base}_last_arg_v; }}",
                    f"void {base}_last_arg_set(uint64_t v) {{ {base}_last_arg_v = v; }}",
                ]
            contents_methods = [md for md in methods if md["spec"]["imp_shape"] == "nsstring_contents_of_file_or_nil"]
            for md in contents_methods:
                base = f"blood_{pkg_name}_{md['opname']}"
                md["spy_bnames"] = {sfx: register_op(spy_svc, blood_op_name(cls_name, md["opname"] + sfx), md["opname"] + sfx)
                                    for sfx in ("_error_flag", "_error_flag_set", "_error_count", "_error_count_inc")}
                spy_lines.append(f'    fn {md["spy_bnames"]["_error_flag"]}() -> u64 = "{base}_error_flag";')
                spy_lines.append(f'    fn {md["spy_bnames"]["_error_flag_set"]}(v: u64) = "{base}_error_flag_set";')
                spy_lines.append(f'    fn {md["spy_bnames"]["_error_count"]}() -> u64 = "{base}_error_count";')
                spy_lines.append(f'    fn {md["spy_bnames"]["_error_count_inc"]}() = "{base}_error_count_inc";')
                for suffix in ("_error_flag", "_error_flag_set", "_error_count", "_error_count_inc"):
                    add_symbol(base + suffix)
                c_lines += [
                    f"static uint64_t {base}_error_flag_v = 0;",
                    f"uint64_t {base}_error_flag(void) {{ return {base}_error_flag_v; }}",
                    f"void {base}_error_flag_set(uint64_t v) {{ {base}_error_flag_v = v; }}",
                    f"static uint64_t {base}_error_count_v = 0;",
                    f"uint64_t {base}_error_count(void) {{ return {base}_error_count_v; }}",
                    f"void {base}_error_count_inc(void) {{ {base}_error_count_v += 1; }}",
                ]
            if emit_dealloc:
                dbase = f"blood_{pkg_name}_{lower}_dealloc"
                _db_sfx = ("_dealloc_count", "_dealloc_count_inc", "_dealloc_last_arg", "_dealloc_last_arg_set")
                dealloc_spy_bnames = {sfx: register_op(spy_svc, blood_op_name(cls_name, lower + sfx), lower + sfx) for sfx in _db_sfx}
                super_dealloc_bname = register_op(spy_svc, blood_op_name(cls_name, f"{lower}_super_dealloc"), f"{lower}_super_dealloc")
                spy_lines.append(f'    fn {dealloc_spy_bnames["_dealloc_count"]}() -> u64 = "{dbase}_count";')
                spy_lines.append(f'    fn {dealloc_spy_bnames["_dealloc_count_inc"]}() = "{dbase}_count_inc";')
                spy_lines.append(f'    fn {dealloc_spy_bnames["_dealloc_last_arg"]}() -> u64 = "{dbase}_last_arg";')
                spy_lines.append(f'    fn {dealloc_spy_bnames["_dealloc_last_arg_set"]}(v: u64) = "{dbase}_last_arg_set";')
                spy_lines.append(f'    fn {super_dealloc_bname}(this: u64) = "{super_dealloc_sym}";')
                for suffix in ("_count", "_count_inc", "_last_arg", "_last_arg_set"):
                    add_symbol(dbase + suffix)
                add_symbol(super_dealloc_sym)
                c_lines += [
                    f"static uint64_t {dbase}_count_v = 0;",
                    f"uint64_t {dbase}_count(void) {{ return {dbase}_count_v; }}",
                    f"void {dbase}_count_inc(void) {{ {dbase}_count_v += 1; }}",
                    f"static uint64_t {dbase}_last_arg_v = 0;",
                    f"uint64_t {dbase}_last_arg(void) {{ return {dbase}_last_arg_v; }}",
                    f"void {dbase}_last_arg_set(uint64_t v) {{ {dbase}_last_arg_v = v; }}",
                    f"void {super_dealloc_sym}(uint64_t self_raw) {{",
                    f"    struct objc_super sup = {{ (id)(uintptr_t)self_raw, class_getSuperclass(object_getClass((id)(uintptr_t)self_raw)) }};",
                    f'    ((void (*)(struct objc_super *, SEL))objc_msgSendSuper)(&sup, sel_getUid("dealloc"));',
                    f"}}",
                ]
                need_super_helpers.append(cls_name)
            spy_lines.append("}")
            spy_lines.append("")
            lines.extend(spy_lines)
            c_chunks.append("\n".join(c_lines))

            # --- ivar lookup helpers (Option<Ivar>: no trap needed on the impossible None path) ---
            for iv_name in ivars:
                helper = subclass_ivar_helper_name(lower, iv_name)
                lines.append(f"priv fn {helper}(obj: objc.Id<objc.AnyObj>) -> Option<objc.Ivar> needs {{ objc.ClassRuntime, objc.Runtime }} {{")
                lines.append("    match objc.object_class<objc.AnyObj>(obj) {")
                lines.append(f'        .Some(cls) => objc.class_ivar(cls, "{iv_name}"),')
                lines.append(f'        .None => match objc.Runtime.get_class(std.ffi.cstr_static("{cls_name}")) {{')
                lines.append(f'            .Some(cls2) => objc.class_ivar(cls2, "{iv_name}"),')
                lines.append("            .None => Option.None")
                lines.append("        }")
                lines.append("    }")
                lines.append("}")
                lines.append("")

            # --- empty-string Ptr helper (contents-shape miss default) ---
            # IMPs must NOT return nil through Id-returning generated ops: the
            # result marshalling asserts non-null (probed: assertion_failed in
            # the IMP frame). Miss paths therefore return @"". Emitted once per
            # subclass that uses a contents shape.
            if any(md["spec"]["imp_shape"] == "nsstring_contents_of_file_or_nil" for md in methods):
                lines.append(f'priv fn {lower}_empty_string_ptr() -> std.ffi.Ptr<u8> needs {{ {svc_name("NSString")}, std.Unsafe }} {{')
                lines.append(f'    let e = {svc_name("NSString")}.{blood_op_name("NSString", "nsstring_string_with_utf8_string")}({svc_name("NSString")}.{cls_op_name("NSString")}(), std.ffi.cstr_static(""))')
                lines.append("    let raw = objc.Id.raw_value<objc.NsString>(e)")
                lines.append("    objc.Id.forget<objc.NsString>(move e)")
                lines.append("    std.ffi.Ptr.from_raw<u8>(raw)")
                lines.append("}")
                lines.append("")

            # --- IMP bodies ---
            for md in methods:
                m = md["spec"]
                shape = m["imp_shape"]
                sig_params = imp_params(m)
                ret_clause = imp_ret_clause(m)
                lines.append(f'@c_fn("{md["imp_sym"]}")')
                lines.append(f"pub fn {md['imp_fn']}({sig_params}){ret_clause} {{")
                if shape == "nsstring_literal":
                    lines.append(f"    provide {{ std.Unsafe, {svc_name('NSString')} }} {{")
                    lines.append(f'        let s = {svc_name("NSString")}.{blood_op_name("NSString", "nsstring_string_with_utf8_string")}({svc_name("NSString")}.{cls_op_name("NSString")}(), std.ffi.cstr_static("{m["literal"]}"))')
                    lines.append("        let raw = objc.Id.raw_value<objc.NsString>(s)")
                    lines.append("        objc.Id.forget<objc.NsString>(move s)")
                    lines.append("        std.ffi.Ptr.from_raw<u8>(raw)")
                    lines.append("    }")
                elif shape == "nsstring_from_ivar":
                    helper = subclass_ivar_helper_name(lower, m["ivar"])
                    lines.append("    provide { std.Unsafe, objc.ClassRuntime, objc.Runtime } {")
                    lines.append("        objc.with_receiver<std.ffi.Ptr<u8>>(this, |obj: objc.Id<objc.AnyObj>| -> std.ffi.Ptr<u8> {")
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append("                .Some(iv) => {")
                    lines.append("                    let raw: u64 = objc.ivar_get<u64, objc.AnyObj>(obj, iv)")
                    lines.append("                    if raw == 0u64 { std.ffi.Ptr.null<u8>() } else { std.ffi.Ptr.from_raw<u8>(raw) }")
                    lines.append("                }")
                    lines.append("                .None => std.ffi.Ptr.null<u8>()")
                    lines.append("            }")
                    lines.append("        })")
                    lines.append("    }")
                elif shape == "return_ivar_u64":
                    helper = subclass_ivar_helper_name(lower, m["ivar"])
                    lines.append("    provide { std.Unsafe, objc.ClassRuntime, objc.Runtime } {")
                    lines.append("        objc.with_receiver<u64>(this, |obj: objc.Id<objc.AnyObj>| -> u64 {")
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append("                .Some(iv) => objc.ivar_get<u64, objc.AnyObj>(obj, iv),")
                    lines.append("                .None => 0u64")
                    lines.append("            }")
                    lines.append("        })")
                    lines.append("    }")
                elif shape == "store_u64_arg_to_ivar":
                    helper = subclass_ivar_helper_name(lower, m["ivar"])
                    pname = m["params"][0]["name"]
                    lines.append("    provide { std.Unsafe, objc.ClassRuntime, objc.Runtime } {")
                    lines.append("        objc.with_receiver<()>(this, |obj: objc.Id<objc.AnyObj>| {")
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append(f"                .Some(iv) => objc.ivar_set<u64, objc.AnyObj>(obj, iv, {pname}),")
                    lines.append("                .None => ()")
                    lines.append("            }")
                    lines.append("        })")
                    lines.append("    }")
                elif shape == "store_object_arg_to_ivar":
                    # OWNING setter: retain the new value BEFORE releasing the old
                    # (re-setting the same object is then a net no-op). Retain/release
                    # go through the generated GenNSObject ops (extern service):
                    # providing the DarwinArc *layer* inside an @c_fn is refused
                    # (`unsupported construct: provide`, probed) — extern only.
                    helper = subclass_ivar_helper_name(lower, m["ivar"])
                    pname = m["params"][0]["name"]
                    lines.append(f"    provide {{ std.Unsafe, objc.ClassRuntime, objc.Runtime, {svc_name('NSObject')} }} {{")
                    lines.append("        objc.with_receiver<()>(this, |obj: objc.Id<objc.AnyObj>| {")
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append("                .Some(iv) => {")
                    lines.append(f"                    let raw = {pname}.raw()")
                    lines.append("                    let old: u64 = objc.ivar_get<u64, objc.AnyObj>(obj, iv)")
                    lines.append("                    if raw != 0u64 {")
                    lines.append("                        let held = objc.Id.from_raw_unchecked<objc.AnyObj>(raw)")
                    lines.append(f"                        let kept_raw: u64 = match {svc_name('NSObject')}.{blood_op_name('NSObject', 'nsobject_retain')}(held) {{")
                    lines.append("                            .Some(k) => { let r = objc.Id.raw_value<objc.AnyObj>(k); objc.Id.forget<objc.AnyObj>(move k); r }")
                    lines.append("                            .None => raw")
                    lines.append("                        }")
                    lines.append("                        objc.Id.forget<objc.AnyObj>(move held)")
                    lines.append("                        objc.ivar_set<u64, objc.AnyObj>(obj, iv, kept_raw)")
                    lines.append("                    } else {")
                    lines.append("                        objc.ivar_set<u64, objc.AnyObj>(obj, iv, 0u64)")
                    lines.append("                    }")
                    lines.append("                    if old != 0u64 {")
                    lines.append("                        let old_id = objc.Id.from_raw_unchecked<objc.AnyObj>(old)")
                    lines.append(f"                        {svc_name('NSObject')}.{blood_op_name('NSObject', 'nsobject_release')}(old_id)")
                    lines.append("                        objc.Id.forget<objc.AnyObj>(move old_id)")
                    lines.append("                    }")
                    lines.append("                }")
                    lines.append("                .None => ()")
                    lines.append("            }")
                    lines.append("        })")
                    lines.append("    }")
                elif shape == "record_object_arg_spy":
                    helper = subclass_ivar_helper_name(lower, m["ivar"])
                    pname = m["params"][0]["name"]
                    lines.append(f"    provide {{ std.Unsafe, objc.ClassRuntime, objc.Runtime, {spy_svc} }} {{")
                    lines.append(f"        {spy_svc}.{md['spy_bnames']['_count_inc']}()")
                    lines.append(f"        {spy_svc}.{md['spy_bnames']['_last_arg_set']}({pname}.raw())")
                    lines.append("        objc.with_receiver<()>(this, |obj: objc.Id<objc.AnyObj>| {")
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append(f"                .Some(iv) => objc.ivar_set<u64, objc.AnyObj>(obj, iv, {pname}.raw()),")
                    lines.append("                .None => ()")
                    lines.append("            }")
                    if "count_ivar" in m:
                        chelper = subclass_ivar_helper_name(lower, m["count_ivar"])
                        lines.append(f"            match {chelper}(obj) {{")
                        lines.append("                .Some(iv) => {")
                        lines.append("                    let c: u64 = objc.ivar_get<u64, objc.AnyObj>(obj, iv)")
                        lines.append("                    objc.ivar_set<u64, objc.AnyObj>(obj, iv, c + 1u64)")
                        lines.append("                }")
                        lines.append("                .None => ()")
                        lines.append("            }")
                    lines.append("        })")
                    lines.append("    }")
                elif shape == "nsstring_concat_two_args":
                    # Both object args are read inside the IMP via the plain
                    # (non-failing) GenNSString append op. Nil arg -> nil result.
                    p0 = m["params"][0]["name"]
                    p1 = m["params"][1]["name"]
                    lines.append(f"    provide {{ std.Unsafe, {svc_name('NSString')} }} {{")
                    lines.append(f"        let a_raw = {p0}.raw()")
                    lines.append(f"        let b_raw = {p1}.raw()")
                    lines.append("        if a_raw == 0u64 || b_raw == 0u64 { std.ffi.Ptr.null<u8>() } else {")
                    lines.append("            let a = objc.Id.from_raw_unchecked<objc.NsString>(a_raw)")
                    lines.append("            let b = objc.Id.from_raw_unchecked<objc.NsString>(b_raw)")
                    lines.append(f"            let s = {svc_name('NSString')}.{blood_op_name('NSString', 'nsstring_string_by_appending_string')}(a, b)")
                    lines.append("            let raw = objc.Id.raw_value<objc.NsString>(s)")
                    lines.append("            objc.Id.forget<objc.NsString>(move s)")
                    lines.append("            objc.Id.forget<objc.NsString>(move a)")
                    lines.append("            objc.Id.forget<objc.NsString>(move b)")
                    lines.append("            std.ffi.Ptr.from_raw<u8>(raw)")
                    lines.append("        }")
                    lines.append("    }")
                elif shape == "array_count_plus_u64":
                    # The NSArray ARG's contents are read inside the IMP via the
                    # plain GenNSArray count op; nil array counts as 0.
                    arr_name = m["params"][0]["name"]
                    bonus_name = m["params"][1]["name"]
                    lines.append(f"    provide {{ std.Unsafe, {svc_name('NSArray')} }} {{")
                    lines.append(f"        let n: u64 = if {arr_name}.raw() == 0u64 {{ 0u64 }} else {{")
                    lines.append(f"            let a = objc.Id.from_raw_unchecked<NsArray>({arr_name}.raw())")
                    lines.append(f"            let c = {svc_name('NSArray')}.{blood_op_name('NSArray', 'nsarray_count')}(a)")
                    lines.append("            objc.Id.forget<NsArray>(move a)")
                    lines.append("            c")
                    lines.append("        }")
                    lines.append(f"        n + {bonus_name}")
                    lines.append("    }")
                elif shape == "ivar_array_count_plus_u64":
                    # Like array_count_plus_u64 but the array comes from an ivar slot.
                    helper = subclass_ivar_helper_name(lower, m["ivar"])
                    bonus_name = m["params"][0]["name"]
                    lines.append(f"    provide {{ std.Unsafe, objc.ClassRuntime, objc.Runtime, {svc_name('NSArray')} }} {{")
                    lines.append("        objc.with_receiver<u64>(this, |obj: objc.Id<objc.AnyObj>| -> u64 {")
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append("                .Some(iv) => {")
                    lines.append("                    let raw: u64 = objc.ivar_get<u64, objc.AnyObj>(obj, iv)")
                    lines.append(f"                    if raw == 0u64 {{ {bonus_name} }} else {{")
                    lines.append("                        let a = objc.Id.from_raw_unchecked<NsArray>(raw)")
                    lines.append(f"                        let c = {svc_name('NSArray')}.{blood_op_name('NSArray', 'nsarray_count')}(a)")
                    lines.append("                        objc.Id.forget<NsArray>(move a)")
                    lines.append(f"                        c + {bonus_name}")
                    lines.append("                    }")
                    lines.append("                }")
                    lines.append(f"                .None => {bonus_name}")
                    lines.append("            }")
                    lines.append("        })")
                    lines.append("    }")
                elif shape == "nsstring_contents_of_file_or_nil":
                    # D3 fallback: NO fails{} call (refused in @c_fn, probed).
                    # Pre-check with the non-failing fileExistsAtPath: op, read with
                    # the plain stringWithContentsOfFile: op (nil on miss), record
                    # the spy error flag/count, return @"" as the default (nil
                    # returns through Id-returning ops trap, probed).
                    pname = m["params"][0]["name"]
                    lines.append(f"    provide {{ std.Unsafe, {svc_name('NSString')}, {svc_name('NSFileManager')}, {spy_svc} }} {{")
                    lines.append(f"        let p_raw = {pname}.raw()")
                    lines.append("        if p_raw == 0u64 {")
                    lines.append(f"            {spy_svc}.{md['spy_bnames']['_error_flag_set']}(1u64)")
                    lines.append(f"            {spy_svc}.{md['spy_bnames']['_error_count_inc']}()")
                    lines.append(f"            {lower}_empty_string_ptr()")
                    lines.append("        } else {")
                    lines.append("            let p = objc.Id.from_raw_unchecked<objc.NsString>(p_raw)")
                    lines.append(f"            let mgr = {svc_name('NSFileManager')}.{blood_op_name('NSFileManager', 'nsfilemanager_default_manager')}({svc_name('NSFileManager')}.{cls_op_name('NSFileManager')}())")
                    lines.append(f"            let exists = {svc_name('NSFileManager')}.{blood_op_name('NSFileManager', 'nsfilemanager_file_exists_at_path')}(mgr, p)")
                    lines.append("            objc.Id.forget<NsFileManager>(move mgr)")
                    lines.append("            if !exists {")
                    lines.append(f"                {spy_svc}.{md['spy_bnames']['_error_flag_set']}(1u64)")
                    lines.append(f"                {spy_svc}.{md['spy_bnames']['_error_count_inc']}()")
                    lines.append("                objc.Id.forget<objc.NsString>(move p)")
                    lines.append(f"                {lower}_empty_string_ptr()")
                    lines.append("            } else {")
                    lines.append(f"                match {svc_name('NSString')}.{blood_op_name('NSString', 'nsstring_string_with_contents_of_file')}({svc_name('NSString')}.{cls_op_name('NSString')}(), p) {{")
                    lines.append("                    .Some(s) => {")
                    lines.append(f"                        {spy_svc}.{md['spy_bnames']['_error_flag_set']}(0u64)")
                    lines.append("                        let raw = objc.Id.raw_value<objc.AnyObj>(s)")
                    lines.append("                        objc.Id.forget<objc.AnyObj>(move s)")
                    lines.append("                        objc.Id.forget<objc.NsString>(move p)")
                    lines.append("                        std.ffi.Ptr.from_raw<u8>(raw)")
                    lines.append("                    }")
                    lines.append("                    .None => {")
                    lines.append(f"                        {spy_svc}.{md['spy_bnames']['_error_flag_set']}(1u64)")
                    lines.append(f"                        {spy_svc}.{md['spy_bnames']['_error_count_inc']}()")
                    lines.append("                        objc.Id.forget<objc.NsString>(move p)")
                    lines.append(f"                        {lower}_empty_string_ptr()")
                    lines.append("                    }")
                    lines.append("                }")
                    lines.append("            }")
                    lines.append("        }")
                    lines.append("    }")
                lines.append("}")
                lines.append("")

            # --- emitted dealloc IMP (emit_dealloc subclasses only) ---
            if emit_dealloc:
                lines.append(f'@c_fn("{dealloc_imp_sym}")')
                lines.append(f"pub fn {dealloc_imp_fn}(this: std.ffi.Ptr<u8>, cmd: objc.ObjcSel) {{")
                lines.append(f"    provide {{ std.Unsafe, objc.ClassRuntime, objc.Runtime, {svc_name('NSObject')}, {spy_svc} }} {{")
                lines.append(f"        {spy_svc}.{dealloc_spy_bnames['_dealloc_count_inc']}()")
                lines.append(f"        {spy_svc}.{dealloc_spy_bnames['_dealloc_last_arg_set']}(this.raw())")
                lines.append("        objc.with_receiver<()>(this, |obj: objc.Id<objc.AnyObj>| {")
                for iv_name in owning_ivars:
                    helper = subclass_ivar_helper_name(lower, iv_name)
                    lines.append(f"            match {helper}(obj) {{")
                    lines.append("                .Some(iv) => {")
                    lines.append("                    let old: u64 = objc.ivar_get<u64, objc.AnyObj>(obj, iv)")
                    lines.append("                    if old != 0u64 {")
                    lines.append("                        let old_id = objc.Id.from_raw_unchecked<objc.AnyObj>(old)")
                    lines.append(f"                        {svc_name('NSObject')}.{blood_op_name('NSObject', 'nsobject_release')}(old_id)")
                    lines.append("                        objc.Id.forget<objc.AnyObj>(move old_id)")
                    lines.append("                        objc.ivar_set<u64, objc.AnyObj>(obj, iv, 0u64)")
                    lines.append("                    }")
                    lines.append("                }")
                    lines.append("                .None => ()")
                    lines.append("            }")
                lines.append("        })")
                lines.append(f"        {spy_svc}.{super_dealloc_bname}(this.raw())")
                lines.append("    }")
                lines.append("}")
                lines.append("")

            # --- class accessor ---
            lines.append(f"pub fn {lower}_class() -> Option<objc.ObjcClass> needs {{ objc.Runtime }} {{")
            lines.append(f'    objc.Runtime.get_class(std.ffi.cstr_static("{cls_name}"))')
            lines.append("}")
            lines.append("")

            # --- idempotent registration ---
            needs_list = ["objc.Runtime", "objc.ClassRuntime", svc, spy_svc, "std.Unsafe"]
            needs_str = ", ".join(needs_list)
            lines.append("/// Register the class pair exactly once (idempotent; second calls adopt the class).")
            lines.append("/// Call from the main thread before any other op on this subclass. Builder steps")
            lines.append("/// dispose the linear ClassBuilder on every failure path; never leaks a pair.")
            lines.append(f"pub fn {lower}_register() -> Result<objc.ObjcClass, objc.ClassError> needs {{ {needs_str} }} {{")
            # NOTE: no `if false {}` dummy IMP calls here (raise-trampoline style):
            # a provide-style @c_fn fn is an @export root and calling it from a plain
            # fn is refused at check (service_wiring, probed). The @c_symbol cb()
            # extern refs below are the only Blood-side references to the IMP bodies.
            lines.append(f"    if {spy_svc}.{flag_bname}() != 0u64 {{")
            lines.append(f'        match objc.Runtime.get_class(std.ffi.cstr_static("{cls_name}")) {{')
            lines.append("            .Some(c) => return .Ok(c),")
            lines.append("            .None => return .Err(objc.ClassError.AllocateFailed)")
            lines.append("        }")
            lines.append("    }")
            lines.append(f'    let superclass = match objc.Runtime.get_class(std.ffi.cstr_static("{super_name}")) {{')
            lines.append("        .Some(c) => c,")
            lines.append("        .None => return .Err(objc.ClassError.AllocateFailed)")
            lines.append("    }")
            lines.append(f'    let b = match objc.allocate_class(superclass, "{cls_name}") {{')
            lines.append("        .Ok(b) => b,")
            lines.append("        .Err(e) => {")
            lines.append(f'            match objc.Runtime.get_class(std.ffi.cstr_static("{cls_name}")) {{')
            lines.append(f"                .Some(c) => {{ {spy_svc}.{flag_set_bname}(1u64); return .Ok(c) }}")
            lines.append("                .None => return .Err(e)")
            lines.append("            }")
            lines.append("        }")
            lines.append("    }")
            for iv_name, iv_ty in ivars.items():
                enc_const, iv_size, iv_align = SUBCLASS_IVAR_TYPES[iv_ty]
                lines.append(f'    match objc.add_ivar(mut b, "{iv_name}", {iv_size}u64, {iv_align}u64, {enc_const}) {{')
                lines.append("        .Ok(()) => {}")
                lines.append("        .Err(e) => { objc.dispose_class(move b); return .Err(e) }")
                lines.append("    }")
            for md in methods:
                m = md["spec"]
                slug = md["slug"]
                lines.append(f'    let sel_{slug} = objc.Runtime.sel_register(std.ffi.cstr_static("{m["selector"]}"))')
                lines.append(f"    let imp_{slug} = match objc.Imp.from_c_fn<{imp_sig(m)}>({svc}.{md['cb_bname']}()) {{")
                lines.append("        .Some(i) => i,")
                lines.append("        .None => { objc.dispose_class(move b); return .Err(objc.ClassError.NullImp) }")
                lines.append("    }")
                lines.append(f'    match objc.add_method(mut b, sel_{slug}, imp_{slug}, "{method_types(m)}") {{')
                lines.append("        .Ok(()) => {}")
                lines.append("        .Err(e) => { objc.dispose_class(move b); return .Err(e) }")
                lines.append("    }")
            if emit_dealloc:
                lines.append('    let sel_dealloc = objc.Runtime.sel_register(std.ffi.cstr_static("dealloc"))')
                lines.append(f"    let imp_dealloc = match objc.Imp.from_c_fn<fn(std.ffi.Ptr<u8>, objc.ObjcSel) -> ()>({svc}.{dealloc_cb_bname}()) {{")
                lines.append("        .Some(i) => i,")
                lines.append("        .None => { objc.dispose_class(move b); return .Err(objc.ClassError.NullImp) }")
                lines.append("    }")
                lines.append('    match objc.add_method(mut b, sel_dealloc, imp_dealloc, "v@:") {')
                lines.append("        .Ok(()) => {}")
                lines.append("        .Err(e) => { objc.dispose_class(move b); return .Err(e) }")
                lines.append("    }")
            for _proto in (sub.get("protocols", []) or []):
                _pslug = _proto.lower()
                lines.append(f'    let proto_{_pslug} = match objc.protocol("{_proto}") {{')
                lines.append(f'        .Some(p) => p,')
                lines.append(f'        .None => {{ objc.dispose_class(move b); return .Err(objc.ClassError.AddFailed) }}')
                lines.append(f'    }}')
                lines.append(f'    match objc.add_protocol(mut b, proto_{_pslug}) {{')
                lines.append(f'        .Ok(()) => {{}}')
                lines.append(f'        .Err(e) => {{ objc.dispose_class(move b); return .Err(e) }}')
                lines.append(f'    }}')
            lines.append("    let cls = objc.register_class(move b)")
            lines.append(f"    {spy_svc}.{flag_set_bname}(1u64)")
            lines.append("    .Ok(cls)")
            lines.append("}")
            lines.append("")
            lines.append(f"pub fn {lower}_new_registered() -> Result<objc.Retained<{marker}>, objc.ClassError> needs {{ {needs_str} }} {{")
            lines.append(f"    match {lower}_register() {{")
            lines.append(f"        .Ok(cls) => .Ok({svc}.{new_bname}(cls)),")
            lines.append("        .Err(e) => .Err(e)")
            lines.append("    }")
            lines.append("}")
            lines.append("")
            all_lines.extend(lines)
        if not c_chunks:
            return all_lines, None
        objc_imports = (
            "#import <Foundation/Foundation.h>\n#import <objc/message.h>\n" if need_super_helpers else ""
        )
        c_text = (
            "// GENERATED by gen/apple/python/gen_blood_objc.py — do not edit by hand.\n"
            "// C-global spy state for generated custom subclasses (extern-service spy style):\n"
            "// `@c_fn` IMP bodies `provide` the spy service fresh per call, so counters/flags\n"
            "// live here (plain C globals), never in pure-Blood layer state.\n"
            "#include <stdint.h>\n" + objc_imports + "\n"
            + "\n\n".join(c_chunks) + "\n"
        )
        return all_lines, c_text

    opnames_by_class = {}
    for cls in classes:
        emitted_selectors = set()
        for e in by_class.get(cls, []):
            # BULK PROBE: generic+concrete variants share "<cls>_<name>" opname
            # (e.g. foo[S] and foo); emit first, record rest as skipped duplicates.
            _cand_op = fit_ident(f"{cls.lower()}_{e['name']}")  # BULK PROBE fit
            if _cand_op in opnames_by_class.get(cls, set()):
                coverage.append({"class": cls, "method": e["name"], "status": "skipped",
                                 "reason": "duplicate opname (generic/concrete variant)"})
                continue
            try:
                sel, op = emit(e, cls, "emitted")
                emitted_selectors.add(sel)
                opnames_by_class.setdefault(cls, set()).add(op)
            except Skip as sk:
                coverage.append({"class": cls, "method": e["name"], "status": "skipped", "reason": sk.reason})
        chain = []
        cur = superclasses.get(cls)
        while cur:
            chain.append(cur)
            cur = superclasses.get(cur)
        chain += [p for c in [cls] + chain for p in adopted.get(c, [])]
        for anc in chain:
            for e in by_class.get(anc, []):
                try:
                    _extra = 0
                    if bridge_enabled and is_bridge_candidate(e):
                        _lanes = tuple_lanes(e["ret"])
                        _extra = len(_lanes) - 1 if _lanes else 0
                    sel_guess, _, _ = selector_of(e, mlink, extra=_extra)
                except Skip:
                    continue
                if sel_guess in emitted_selectors:
                    continue
                if e["raises"]:
                    continue  # bulk probe: inherited raise trampolines not duplicated per subclass
                cand = f"{cls.lower()}_{e['name']}"
                if cand in opnames_by_class.get(cls, set()):
                    cand = cand + "_" + anc.lower()
                try:
                    sel, op = emit(e, cls, "emitted-inherited", opname_override=cand)
                    emitted_selectors.add(sel)
                    opnames_by_class.setdefault(cls, set()).add(op)
                except Skip:
                    pass

    def maker_name(fn_sig: str, prefix: str = None) -> str:
        if prefix is None:
            prefix = MAKER_PREFIX
        slug = fn_sig
        slug = slug.replace("objc.Id<objc.AnyObj>", "id_anyobj").replace("objc.Id<objc.NsString>", "id_nsstring")
        slug = slug.replace("objc.Id<", "id_").replace("Option<", "opt_").replace("std.ffi.Ptr<u8>", "ptr_u8")
        slug = slug.replace("mut bool", "mutbool").replace("fn(", "").replace(" -> ", "_ret_")
        slug = slug.replace(",", "_").replace(" ", "").replace("<", "_").replace(">", "").replace("(", "").replace(")", "")
        slug = slug.replace(".", "_")
        new = fit_ident(prefix + slug)  # BULK PROBE fit
        _legacy_pfx = MAKER_ONCE_PREFIX if prefix == MAKER_ONCE_PREFIX else "mk_once_" if prefix.startswith("mk_once_") or prefix == "make_once_" else "mk_"
        _record("makers", fit_ident(_legacy_pfx + slug), new)
        return new

    # ---- Async completion companions (spec `async_completions` whitelist) ----
    # Detection is the spec whitelist ONLY (never selector heuristics); types are
    # derived from the MoonBit generated entry via plan_params (single source).
    # Emission shape (probe-proven): a heap slot of u64 words (one per completion
    # param + done), an @objc_block("once") maker capturing the slot address, a
    # NAMED retain-write helper called from the block body (retains each param
    # +1 into its slot word, done=1 last), and a blocking wrapper that resumes
    # the task, pumps the main runloop in bounded 10ms slices, and on timeout
    # cancels then drains to done before freeing the slot (else use-after-free).
    _marker_to_cls = {}
    for _c in classes:
        _mk = marker_of(_c)
        _marker_to_cls[_mk] = _c
        _marker_to_cls[_mk.replace("objc.", "")] = _c
        _marker_to_cls[_c] = _c

    def _find_op(svc_cls, selector):
        for ln in services.get(svc_cls, []):
            if f'@objc("{selector}")' in ln:
                m = re.search(r"fn (\w+)\(", ln)
                if m:
                    return m.group(1)
        return None

    def _field_name(mcls, marker):
        _tbl = {"NSData": "data", "NSURLResponse": "response", "NSError": "error", "NSURL": "url"}
        if mcls in _tbl:
            return _tbl[mcls]
        bare = marker.replace("objc.", "")
        s = re.sub(r"(.)([A-Z][a-z]+)", r"\1_\2", bare)
        s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s).lower()
        return s[3:] if s.startswith("ns_") else s

    def emit_async_completion(aspec):
        nonlocal raise_support_needed, async_slot_word_done, async_factory_needed
        cls, method = aspec["class"], aspec["method"]
        want_sel = aspec["selector"]
        def _skip(reason):
            coverage.append({"class": cls, "method": method + "_async", "status": "skipped", "reason": reason})
        entry = next((e for e in by_class.get(cls, []) if e["name"] == method), None)
        if entry is None:
            _skip("async: method not found in MoonBit generated sources")
            return
        session_kind = aspec.get("session", "shared")
        if session_kind not in ("shared", "custom_queue"):
            _skip(f"async: unsupported session {session_kind!r} (expected 'shared' or 'custom_queue')")
            return
        try:
            blood_params, is_class, margs, selector = plan_params(entry)
        except Skip as sk:
            _skip(f"async: {sk.reason}")
            return
        if selector != want_sel:
            _skip(f"async: selector mismatch (spec {want_sel!r} vs parsed {selector!r})")
            return
        block_idx = [i for i, (_n, bt, _p) in enumerate(blood_params) if bt.startswith("objc.ObjcBlock<")]
        if len(block_idx) != 1:
            _skip("async: expected exactly one block param")
            return
        bidx = block_idx[0]
        fn_sig = blood_params[bidx][1][len("objc.ObjcBlock<"):-1]
        closure_ty = makers.get(fn_sig)
        if closure_ty is None:
            for _an, _at in margs:
                if "->" in _at and _at.strip().startswith("("):
                    try:
                        _fs, closure_ty = map_block_sig(_at, method)
                    except Skip:
                        closure_ty = None
                    break
        if closure_ty is None:
            _skip("async: cannot derive closure type for completion block")
            return
        m = re.match(r"^fn\((.*)\) -> (.+)$", fn_sig, re.DOTALL)
        if not m:
            _skip("async: cannot parse completion fn_sig")
            return
        comp_types = [t.strip() for t in split_top(m.group(1))] if m.group(1).strip() else []
        if not comp_types:
            _skip("async: completion block has no params")
            return
        fields = []  # (field_name, comp_type, marker, mcls, is_error)
        for ct in comp_types:
            opt = ct.startswith("Option<") and ct.endswith(">")
            idtype = ct[7:-1] if opt else ct
            if not (idtype.startswith("objc.Id<") and idtype.endswith(">")):
                _skip(f"async: completion param {ct!r} is not an Id type")
                return
            marker = idtype[len("objc.Id<"):-1]
            mcls = _marker_to_cls.get(marker)
            if mcls is None:
                _skip(f"async: completion marker {marker!r} has no spec class")
                return
            if _find_op(mcls, "retain") is None:
                _skip(f"async: Gen{mcls} has no retain op for slot helper")
                return
            fields.append((_field_name(mcls, marker), ct, marker, mcls, mcls == "NSError", opt))
        err_fields = [f for f in fields if f[4]]
        if len(err_fields) > 1 or (err_fields and fields[-1] is not err_fields[0]):
            _skip("async: error param must be unique and last")
            return
        results = [f for f in fields if not f[4]]
        if not results:
            _skip("async: completion has no result fields")
            return
        # task class from the MoonBit return type + resume/cancel ops
        ret_bt = ret_over.get(f"{entry['cls']}::{entry['name']}") or map_type(entry["ret"], "return", entry["bound"], entry["bounds"])
        if not (ret_bt and ret_bt.startswith("objc.Id<")):
            _skip("async: method return is not an Id task type")
            return
        task_marker = ret_bt[len("objc.Id<"):-1]
        task_cls = _marker_to_cls.get(task_marker)
        resume_op = _find_op(task_cls, "resume") if task_cls else None
        cancel_op = _find_op(task_cls, "cancel") if task_cls else None
        shared_op = _find_op(cls, "sharedSession")
        if not task_cls or not resume_op or not cancel_op or (session_kind == "shared" and not shared_op):
            _skip("async: missing task resume/cancel or sharedSession op")
            return
        if session_kind == "custom_queue":
            async_factory_needed = True
            add_symbol(async_factory_symbol)
        once_makers[fn_sig] = closure_ty
        # dedicated once op on the session service (OnceBlock param; the plain
        # op takes ObjcBlock and cannot accept a OnceBlock — probed refusal)
        once_opname = fit_ident(f"{cls.lower()}_{method}_once")
        once_bname = blood_op_name(cls, once_opname)
        once_params = [(n, (f"objc.OnceBlock<{fn_sig}>" if i == bidx else bt), ("" if i == bidx else pfx))
                       for i, (n, bt, pfx) in enumerate(blood_params)]
        if is_class:
            plist = fmt_params(once_params, ("cls", "cls: objc.ObjcClass"))
        else:
            plist = fmt_params(once_params, ("obj", f"obj: objc.Id<{marker_of(cls)}>"))
        _svc = services.setdefault(cls, [])
        if not any(f"fn {once_bname}(" in ln for ln in _svc):
            once_bname = register_op(svc_name(cls), once_bname, once_opname)
            _svc.append(
                f'    @objc("{selector}")\n    fn {once_bname}({", ".join(plist)}) -> {ret_bt};')
        add_symbol(selector)
        raise_support_needed = True
        # retain-word helpers (dedup by completion param type)
        for (_fname, ct, _marker, mcls, _iserr, opt) in fields:
            if ct in async_retain_done:
                continue
            async_retain_done.add(ct)
            hname = fit_ident(f"async_retain_word_{mcls.lower()}")
            svc = svc_name(mcls)
            rop = _find_op(mcls, "retain")
            async_wrappers.append(f"priv fn {hname}(v: {ct}) -> u64 needs {{ {svc} }} {{")
            if opt:
                async_wrappers.append("    match v {")
                async_wrappers.append("        .Some(id) => match " + svc + f".{rop}(id) {{")
                async_wrappers.append("            .Some(r) => {")
                async_wrappers.append("                let w = objc.Id.raw_value<objc.AnyObj>(r)")
                async_wrappers.append("                objc.Id.forget<objc.AnyObj>(move r)")
                async_wrappers.append("                w")
                async_wrappers.append("            }")
                async_wrappers.append("            .None => 0u64")
                async_wrappers.append("        }")
                async_wrappers.append("        .None => 0u64")
                async_wrappers.append("    }")
            else:
                async_wrappers.append(f"    match {svc}.{rop}(v) {{")
                async_wrappers.append("        .Some(r) => {")
                async_wrappers.append("            let w = objc.Id.raw_value<objc.AnyObj>(r)")
                async_wrappers.append("            objc.Id.forget<objc.AnyObj>(move r)")
                async_wrappers.append("            w")
                async_wrappers.append("        }")
                async_wrappers.append("        .None => 0u64")
                async_wrappers.append("    }")
            async_wrappers.append("}")
            async_wrappers.append("")
        # shape helper (dedup by slot shape, e.g. id_id_error)
        shape = "_".join("error" if f[4] else "id" for f in fields)
        shape_key = tuple(ct for (_n, ct, _m, _c, _e, _o) in fields)
        helper_name = fit_ident(f"async_slot_{shape}_complete")
        if shape_key not in async_shapes_done:
            async_shapes_done.add(shape_key)
            hneeds = []
            for f in fields:
                if svc_name(f[3]) not in hneeds:
                    hneeds.append(svc_name(f[3]))
            hneeds.append("std.Unsafe")
            hparams = ", ".join(f"{f[0]}: {f[1]}" for f in fields)
            async_wrappers.append(f"priv fn {helper_name}(slot_addr: u64, {hparams}) needs {{ {', '.join(hneeds)} }} {{")
            async_wrappers.append("    let base = std.ffi.MutPtr.from_raw<u64>(slot_addr)")
            for wi, f in enumerate(fields):
                async_wrappers.append(f"    base.write_at({wi}u64, async_retain_word_{f[3].lower()}({f[0]}))")
            async_wrappers.append(f"    base.write_at({len(fields)}u64, 1u64)")
            async_wrappers.append("}")
            async_wrappers.append("")
        if not async_slot_word_done:
            async_slot_word_done = True
            async_wrappers.append("priv fn async_slot_word(at: std.ffi.Ptr<u8>, i: u64) -> u64 needs { std.Unsafe } {")
            async_wrappers.append("    std.ffi.MutPtr.from_raw<u64>(at.raw()).read_at(i)")
            async_wrappers.append("}")
            async_wrappers.append("")
        # Blocking wrappers, split begin/wait so the task escapes as
        # Retained<Task> (phase 2): begin allocates the slot, creates and
        # resumes the task, and returns (task, slot_addr); wait spins on the
        # slot done word (main-runloop pump for shared sessions, std sleep
        # for custom_queue background sessions), cancels then drains on
        # timeout, frees the slot, releases the task, and translates NSError.
        # bounded/async/cancellable conveniences compose begin + wait.
        stem = method[:-len("_completion_handler")] if method.endswith("_completion_handler") else method
        root_name = fit_ident(f"{cls.lower()}_{stem}")
        variant = "_queue" if session_kind == "custom_queue" else ""
        base_name = fit_ident(root_name + variant + "_async")
        bounded_name = fit_ident(base_name + "_bounded")
        begin_name = fit_ident(base_name + "_begin")
        wait_bounded_name = fit_ident(base_name + "_wait_bounded")
        wait_name = fit_ident(base_name + "_wait")
        cancellable_bounded_name = fit_ident(base_name + "_cancellable_bounded")
        cancellable_name = fit_ident(base_name + "_cancellable")
        wparams = [(n, bt, pfx) for i, (n, bt, pfx) in enumerate(blood_params) if i != bidx]
        wparam_str = ", ".join(f"{pfx}{n}: {bt}" for (n, bt, pfx) in wparams)
        ret_parts = [f"objc.Retained<{f[2]}>" for f in results]
        ret_ty = ret_parts[0] if len(ret_parts) == 1 else "(" + ", ".join(ret_parts) + ")"
        done_idx = len(fields)
        nbytes = (len(fields) + 1) * 8
        maker = maker_name(fn_sig, prefix=MAKER_ONCE_PREFIX)
        closure_params = ", ".join(f[0] for f in fields)
        closure_args = ", ".join(f[0] for f in fields)
        err_field = err_fields[0] if err_fields else None
        task_ret_ty = f"objc.Retained<{task_marker}>"
        sess_marker = marker_of(cls)
        max_spins = int(aspec.get("max_spins", 300))

        def _dedup(xs):
            out = []
            for x in xs:
                if x not in out:
                    out.append(x)
            return out

        field_needs = _dedup([svc_name(f[3]) for f in fields])
        begin_needs = _dedup([svc_name(cls), svc_name(task_cls)] + field_needs
                             + (["AsyncSessionFactory"] if session_kind == "custom_queue" else [])
                             + [MAKER_ONCE_SVC, RAISE_HEAP_SVC, "objc.BlockRuntime", "objc.ObjcArc", "objc.AutoreleasePool", "std.Unsafe"])
        wait_needs = [svc_name(task_cls), svc_name("NSString")]
        if err_fields:
            wait_needs.append(svc_name("NSError"))
        if session_kind == "shared":
            wait_needs += [svc_name("NSRunLoop"), svc_name("NSDate")]
        else:
            wait_needs.append("std.sys.Clock")
        wait_needs = _dedup(wait_needs + [RAISE_HEAP_SVC, "objc.ObjcArc", "objc.AutoreleasePool", "std.Unsafe"])
        all_needs = _dedup(begin_needs + wait_needs)
        begin_needs_str = ", ".join(begin_needs)
        wait_needs_str = ", ".join(wait_needs)
        needs_str = ", ".join(all_needs)

        def _slices(indent):
            if session_kind == "custom_queue":
                return [indent + "std.time.sleep(std.time.millis(10))"]
            return [
                indent + f"let dl = {svc_name('NSDate')}.{blood_op_name('NSDate', 'nsdate_date_with_time_interval_since_now')}({svc_name('NSDate')}.{cls_op_name('NSDate')}(), 0.01)",
                indent + f"let _ran = {svc_name('NSRunLoop')}.{blood_op_name('NSRunLoop', 'nsrunloop_run_mode')}(main_loop, mode, dl)",
                indent + "objc.end_autoreleased<NsDate>(move dl)",
            ]

        def _setup():
            if session_kind == "custom_queue":
                return []
            return [
                f"    let main_loop = {svc_name('NSRunLoop')}.{blood_op_name('NSRunLoop', 'nsrunloop_main_run_loop')}({svc_name('NSRunLoop')}.{cls_op_name('NSRunLoop')}())",
                f'    let mode = {svc_name("NSString")}.{blood_op_name("NSString", "nsstring_string_with_utf8_string")}({svc_name("NSString")}.{cls_op_name("NSString")}(), std.ffi.cstr_static("kCFRunLoopDefaultMode"))',
            ]

        def _teardown():
            if session_kind == "custom_queue":
                return []
            return [
                "    objc.end_autoreleased<objc.NsString>(move mode)",
                "    objc.end_autoreleased<NsRunLoop>(move main_loop)",
            ]

        def _cancel_lines(indent):
            return [
                indent + f"let task_id = objc.Id.from_raw_unchecked<{task_marker}>(objc.Retained.raw_value<{task_marker}>(task_r))",
                indent + f"{svc_name(task_cls)}.{cancel_op}(task_id)",
                indent + f"objc.Id.forget<{task_marker}>(move task_id)",
            ]

        # --- begin: slot + block + session + create + retain + resume ---
        b = []
        b.append(f"pub fn {begin_name}({wparam_str}) -> ({task_ret_ty}, u64) needs {{ {begin_needs_str} }} fails {{ objc.Exception }} {{")
        b.append("    let out: Option<std.ffi.Ptr<u8>> = Option.None")
        b.append(f"    if {RAISE_HEAP_SVC}.alloc(mut out, std.ffi.CSize.from_u64(8u64), std.ffi.CSize.from_u64({nbytes}u64)) != 0i32 {{")
        b.append('        fail objc.Exception { name: "BloodAsyncHeapAlloc", reason: "posix_memalign failed" }')
        b.append("    }")
        b.append('    let Option.Some(at) = out else { fail objc.Exception { name: "BloodAsyncHeapAlloc", reason: "posix_memalign returned null" } }')
        b.append("    let base = std.ffi.MutPtr.from_raw<u64>(at.raw())")
        for wi in range(len(fields) + 1):
            b.append(f"    base.write_at({wi}u64, 0u64)")
        b.append("    let slot_addr: u64 = at.raw()")
        b.append(f"    let blk = {MAKER_ONCE_SVC}.{maker}({{ {closure_params} => {helper_name}(slot_addr, {closure_args}) }})")
        b.append("    defer objc.once_block_release(move blk)")
        if session_kind == "custom_queue":
            b.append("    let sess_raw = AsyncSessionFactory.nsurlsession_custom_queue_session()")
            b.append('    if sess_raw == 0u64 { fail objc.Exception { name: "BloodAsyncSessionFactory", reason: "custom-queue session factory returned null" } }')
            b.append(f"    let sess = objc.Id.from_raw_unchecked<{sess_marker}>(sess_raw)")
        else:
            b.append(f"    let sess = {svc_name(cls)}.{shared_op}({svc_name(cls)}.{cls_op_name(cls)}())")
        b.append(f"    defer objc.end_autoreleased<{sess_marker}>(move sess)")
        create_args = ", ".join(["sess"] + [n for (n, _t, _p) in wparams] + ["blk"])
        b.append(f"    let task = {svc_name(cls)}.{once_bname}({create_args})")
        b.append(f"    let task_r = objc.retain<{task_marker}>(task)")
        b.append(f"    objc.end_autoreleased<{task_marker}>(move task)")
        b.append(f"    let task_id = objc.Id.from_raw_unchecked<{task_marker}>(objc.Retained.raw_value<{task_marker}>(task_r))")
        b.append(f"    {svc_name(task_cls)}.{resume_op}(task_id)")
        b.append(f"    objc.Id.forget<{task_marker}>(move task_id)")
        b.append("    (task_r, slot_addr)")
        b.append("}")
        async_wrappers.extend(b)
        async_wrappers.append("")

        # --- wait_bounded: spin, timeout cancel + drain, translate, release task ---
        b = []
        b.append(f"pub fn {wait_bounded_name}(move task_r: {task_ret_ty}, slot_addr: u64, max_spins: u64) -> {ret_ty} needs {{ {wait_needs_str} }} fails {{ objc.Exception }} {{")
        b.append("    let at = std.ffi.Ptr.from_raw<u8>(slot_addr)")
        b.extend(_setup())
        b.append("    let spins: u64 = 0u64")
        b.append(f"    while async_slot_word(at, {done_idx}u64) == 0u64 && spins < max_spins {{")
        b.extend(_slices("        "))
        b.append("        spins += 1u64")
        b.append("    }")
        b.append(f"    if async_slot_word(at, {done_idx}u64) == 0u64 {{")
        b.extend(_cancel_lines("        "))
        b.append("        let drain: u64 = 0u64")
        b.append(f"        while async_slot_word(at, {done_idx}u64) == 0u64 && drain < 300u64 {{")
        b.extend(_slices("            "))
        b.append("            drain += 1u64")
        b.append("        }")
        b.append("    }")
        b.extend(_teardown())
        b.append(f"    if async_slot_word(at, {done_idx}u64) == 0u64 {{")
        b.append(f"        objc.release<{task_marker}>(move task_r)")
        b.append('        fail objc.Exception { name: "BloodAsyncTimeout", reason: "async completion did not arrive; task cancelled and drain exhausted (slot intentionally leaked to avoid use-after-free)" }')
        b.append("    }")
        for wi, f in enumerate(fields):
            b.append(f"    let {f[0]}_w = async_slot_word(at, {wi}u64)")
        b.append(f"    {RAISE_HEAP_SVC}.release(at)")
        if err_field:
            b.append(f"    if {err_field[0]}_w != 0u64 {{")
            for f in results:
                b.append(f"        if {f[0]}_w != 0u64 {{ objc.release<{f[2]}>(objc.Retained.from_raw_unchecked<{f[2]}>({f[0]}_w)) }}")
            em = err_field[2]
            b.append(f"        let err_r = objc.Retained.from_raw_unchecked<{em}>({err_field[0]}_w)")
            b.append(f"        let err_id = objc.Id.from_raw_unchecked<{em}>(objc.Retained.raw_value<{em}>(err_r))")
            b.append(f"        let dom = {svc_name('NSError')}.{blood_op_name('NSError', 'nserror_domain')}(err_id)")
            b.append(f'        let ename = {svc_name("NSString")}.{blood_op_name("NSString", "nsstring_utf8_string")}(dom).to_str() ?? ""')
            b.append(f"        let desc = {svc_name('NSError')}.{blood_op_name('NSError', 'nserror_localized_description')}(err_id)")
            b.append(f'        let reason = {svc_name("NSString")}.{blood_op_name("NSString", "nsstring_utf8_string")}(desc).to_str() ?? ""')
            b.append("        objc.end_autoreleased<objc.NsString>(move dom)")
            b.append("        objc.end_autoreleased<objc.NsString>(move desc)")
            b.append(f"        objc.Id.forget<{em}>(move err_id)")
            b.append(f"        objc.release<{em}>(move err_r)")
            b.append(f"        objc.release<{task_marker}>(move task_r)")
            b.append("        fail objc.Exception { name: ename, reason }")
            b.append("    }")
        for ri, f in enumerate(results):
            b.append(f"    if {f[0]}_w == 0u64 {{")
            for pf in results[:ri]:
                b.append(f"        if {pf[0]}_w != 0u64 {{ objc.release<{pf[2]}>(objc.Retained.from_raw_unchecked<{pf[2]}>({pf[0]}_w)) }}")
            b.append(f"        objc.release<{task_marker}>(move task_r)")
            b.append(f'        fail objc.Exception {{ name: "BloodAsyncMissingResult", reason: "completion handler returned no {f[0]}" }}')
            b.append("    }")
        b.append(f"    objc.release<{task_marker}>(move task_r)")
        if len(results) == 1:
            f0 = results[0]
            b.append(f"    objc.Retained.from_raw_unchecked<{f0[2]}>({f0[0]}_w)")
        else:
            b.append("    (" + ", ".join(f"objc.Retained.from_raw_unchecked<{f[2]}>({f[0]}_w)" for f in results) + ")")
        b.append("}")
        async_wrappers.extend(b)
        async_wrappers.append("")

        # --- wait (unbounded convenience over wait_bounded) ---
        async_wrappers.append(f"pub fn {wait_name}(move task_r: {task_ret_ty}, slot_addr: u64) -> {ret_ty} needs {{ {wait_needs_str} }} fails {{ objc.Exception }} {{")
        async_wrappers.append(f"    {wait_bounded_name}(move task_r, slot_addr, {max_spins}u64)?")
        async_wrappers.append("}")
        async_wrappers.append("")

        begin_call_args = ", ".join(n for (n, _t, _p) in wparams)

        # --- bounded + async conveniences (begin + wait_bounded) ---
        async_wrappers.append(f"pub fn {bounded_name}({wparam_str}, max_spins: u64) -> {ret_ty} needs {{ {needs_str} }} fails {{ objc.Exception }} {{")
        async_wrappers.append(f"    let started = {begin_name}({begin_call_args})?")
        async_wrappers.append("    let (task_r, slot_addr) = started")
        async_wrappers.append(f"    {wait_bounded_name}(move task_r, slot_addr, max_spins)?")
        async_wrappers.append("}")
        async_wrappers.append("")
        call_args = ", ".join([n for (n, _t, _p) in wparams] + [f"{max_spins}u64"])
        async_wrappers.append(f"pub fn {base_name}({wparam_str}) -> {ret_ty} needs {{ {needs_str} }} fails {{ objc.Exception }} {{")
        async_wrappers.append(f"    {bounded_name}({call_args})?")
        async_wrappers.append("}")
        async_wrappers.append("")

        # --- cancellable: spin cancel_after_spins, cancel, drain via wait ---
        b = []
        b.append(f"pub fn {cancellable_bounded_name}({wparam_str}, max_spins: u64, cancel_after_spins: u64) -> {ret_ty} needs {{ {needs_str} }} fails {{ objc.Exception }} {{")
        b.append(f"    let started = {begin_name}({begin_call_args})?")
        b.append("    let (task_r, slot_addr) = started")
        b.append("    let at = std.ffi.Ptr.from_raw<u8>(slot_addr)")
        b.extend(_setup())
        b.append("    let spins: u64 = 0u64")
        b.append(f"    while async_slot_word(at, {done_idx}u64) == 0u64 && spins < cancel_after_spins {{")
        b.extend(_slices("        "))
        b.append("        spins += 1u64")
        b.append("    }")
        b.append(f"    if async_slot_word(at, {done_idx}u64) == 0u64 {{")
        b.extend(_cancel_lines("        "))
        b.append("    }")
        b.extend(_teardown())
        b.append(f"    {wait_bounded_name}(move task_r, slot_addr, max_spins)?")
        b.append("}")
        async_wrappers.extend(b)
        async_wrappers.append("")
        async_wrappers.append(f"pub fn {cancellable_name}({wparam_str}, cancel_after_spins: u64) -> {ret_ty} needs {{ {needs_str} }} fails {{ objc.Exception }} {{")
        async_wrappers.append(f"    {cancellable_bounded_name}({begin_call_args}, {max_spins}u64, cancel_after_spins)?")
        async_wrappers.append("}")
        async_wrappers.append("")
        coverage.append({"class": cls, "method": method + "_async", "status": "emitted-async",
                         "selector": selector, "kind": "instance", "defined_in": cls,
                         "session": session_kind})

    for _aspec in async_specs:
        emit_async_completion(_aspec)
    # `NSString * const` globals (kCAFillModeForwards, ...). Blood has no extern
    # variable form, so each gets a C getter; dlsym because a direct reference
    # to a symbol missing from this SDK slice does not compile. +0, never released.
    const_ops = []
    if spec["package"].get("symbol_consts"):
        for _fn, _var in re.findall(
                r'pub fn (\w+)\(\) -> String\? \{[^}]*?symbol_id_raw\(\s*b"(\w+)"', own_src):
            _g = f"blood_{pkg_name}_sym_{_fn}"
            const_ops.append(f'    fn {_fn}() -> Option<objc.Id<objc.NsString>> = "{_g}";')
            bridges.append(f"void *{_g}(void) {{\n"
                           f'  void **p = (void **)dlsym(RTLD_DEFAULT, "{_var}");\n'
                           "  return p ? *p : 0;\n}")
            add_symbol(_g)
            coverage.append({"class": "@const", "method": _fn, "status": "emitted", "selector": _var,
                             "kind": "class", "defined_in": "@const"})
    # Emitted late so subclass symbols/coverage append after the IR-driven ones.
    subclass_lines, subclass_c_text = emit_subclasses()

    gen = []
    gen.append("/// GENERATED by gen/apple/python/gen_blood_objc.py — do not edit by hand.")
    gen.append("/// Source: mbt-objc2 generated MoonBit signatures (clang-IR pipeline output).")
    gen.append("/// Coverage and skip reasons: coverage.json in this package.")
    gen.append(f"namespace {spec['package']['name']};")
    gen.append("")
    if need_nsrange:
        gen += ["/// `NSRange` as passed/returned by value (two u64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct NsRange {",
                "    pub location: u64,", "    pub length: u64,", "}", ""]
    if need_edgeinsets:
        gen += ["/// `NSEdgeInsets` by value (four f64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct NsEdgeInsets {",
                "    pub top: f64,", "    pub left: f64,", "    pub bottom: f64,", "    pub right: f64,", "}", ""]
    if need_dirinsets:  # BULK PROBE
        gen += ["/// `NSDirectionalEdgeInsets` by value (four f64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct NsDirectionalEdgeInsets {",
                "    pub top: f64,", "    pub leading: f64,", "    pub bottom: f64,", "    pub trailing: f64,", "}", ""]
    if need_cgaffine:  # BULK PROBE
        gen += ["/// `CGAffineTransform` by value (six f64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct CgAffineTransform {",
                "    pub a: f64,", "    pub b: f64,", "    pub c: f64,", "    pub d: f64,", "    pub tx: f64,", "    pub ty: f64,", "}", ""]
    if need_uiedgeinsets:  # round16-uikitprep
        gen += ["/// `UIEdgeInsets` by value (four f64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct UiEdgeInsets {",
                "    pub top: f64,", "    pub left: f64,", "    pub bottom: f64,", "    pub right: f64,", "}", ""]
    if need_cgvector:  # round16-uikitprep
        gen += ["/// `CGVector` by value (two f64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct CgVector {",
                "    pub dx: f64,", "    pub dy: f64,", "}", ""]
    if any("NsOperatingSystemVersion" in line for svc in services.values() for line in svc) or any("NsOperatingSystemVersion" in line for line in bridge_wrappers):
        gen += ["/// `NSOperatingSystemVersion` by value (three i64 lanes).",
                "@derive(Copy)", "@repr(C)", "pub struct NsOperatingSystemVersion {",
                "    pub major_version: i64,", "    pub minor_version: i64,", "    pub patch_version: i64,", "}", ""]
    for _tok in spec["package"].get("records", []):
        _rname, _rdoc, _rfields = RECORD_DEFS[_tok]
        gen += [f"/// `{_tok}` by value ({_rdoc}).",
                "@derive(Eq, Copy)", "@repr(C)", f"pub struct {_rname} {{"]
        gen += [f"    pub {_n}: {_t}," for _n, _t in _rfields]
        gen += ["}", ""]
    if (need_encoding or bridge_need_encoding) and enc_consts:
        _record("markers", "NSStringEncoding", ENC_TYPE)
        gen += [f"/// `{ENC_TYPE}` as a transparent u64 wrapper (sparse/duplicate values",
                "/// rule out fieldless enums). Constants mirror mbt-objc2's generated table.",
                "@derive(Copy)", "@repr(transparent)", f"pub struct {ENC_TYPE} {{",
                "    priv raw: u64,", "}", "",
                f"pub fn {ENC_TYPE}.from_raw(raw: u64) -> {ENC_TYPE} {{",
                f"    {ENC_TYPE} {{ raw }}", "}", "",
                f"pub fn {ENC_TYPE}.raw(enc: {ENC_TYPE}) -> u64 {{",
                "    enc.raw", "}", ""]
        for cname, cval in enc_consts:
            gen.append(f"pub const {const_screaming(cname)}: {ENC_TYPE} = {ENC_TYPE} {{ raw: {cval}u64 }}")
        gen.append("")
    _all_markers = set(used_markers)
    for _c in classes:
        _m = marker_of(_c)
        if "." not in _m:
            _all_markers.add(_m)
    _marker_cls = {}
    for _c in classes:
        _marker_cls.setdefault(marker_of(_c), _c)
    for _sub in subclasses_spec:
        _marker_cls.setdefault(marker_of(_sub["class"]), _sub["class"])
    for mk in sorted(_all_markers):
        if mk in ("UiEdgeInsets", "CgVector"):
            continue  # round16-uikitprep: by-value records emitted above, never empty markers
        _mc = _marker_cls.get(mk)
        if _mc:
            gen.append(f"/// Marker handle type for generated `{_mc}` bindings.")
        else:
            gen.append("/// Marker handle type for generated bindings.")
        gen.append(f"pub struct {mk} {{}}")
        gen.append("")
    if bridge_structs:
        gen.append("// ============================================================================")
        gen.append("// Pack-bridge out structs for tuple-return / object-Out methods (`bridge_out.m`).")
        gen.append("// ============================================================================")
        gen.append("")
        gen.extend(bridge_structs)
    clsnames = {c: c.lower() for c in classes}
    for cls in classes:
        # BULK PROBE: always emit the service (cls_ accessor) even when every
        # op skipped; previously such classes had no service at all.
        gen.append(f"/// Generated `{cls}` class accessor and selector ops.")
        gen.append(f"pub extern service {svc_name(cls)} {{")
        gen.append(f'    @objc_class("{cls}")')
        gen.append(f"    fn {cls_op_name(cls)}() -> objc.ObjcClass;")
        gen.extend(services.get(cls, []))  # BULK PROBE
        gen.append("}")
        gen.append("")
    if const_ops:
        gen += ["/// Framework string constants (`None` when this OS lacks the symbol).",
                "pub extern service ConstsSys {"] + const_ops + ["}", ""]
    for cls in classes:
        if cls not in bridge_services:
            continue
        gen.append(f"/// Generated `{cls}` pack-bridge ops for tuple-return / object-Out methods.")
        gen.append(f"pub extern service {bridge_svc_name(cls)} {{")
        gen.extend(bridge_services[cls])
        gen.append("}")
        gen.append("")
    if wrappers:
        gen.append("// ============================================================================")
        gen.append("// Guarded trampolines for `raise CocoaError` methods (see gen_blood_objc.py).")
        gen.append("// Roots using these wrappers must `provide { std.Unsafe }`.")
        gen.append("// ============================================================================")
        gen.append("")
        gen.extend(wrappers)
    if bridge_wrappers:
        gen.append("// ============================================================================")
        gen.append("// Pack-bridge wrappers for tuple-return / object-Out methods (see gen_blood_objc.py).")
        gen.append("// Out lanes fold into the return tuple; object lanes are `Option<Id<T>>`.")
        gen.append("// ============================================================================")
        gen.append("")
        gen.extend(bridge_wrappers)
    if async_wrappers:
        gen.append("// ============================================================================")
        gen.append("// Async completion companions (spec `async_completions`): blocking wrappers over")
        gen.append("// once-block heap slots. Completion params are retained (+1) into the slot by a")
        gen.append("// named helper; the wrapper pumps the main runloop (bounded, then cancel + drain")
        gen.append("// on timeout) and translates `NSError` to `objc.Exception` (domain -> name,")
        gen.append("// localizedDescription -> reason; the numeric code is lost in translation).")
        gen.append("// Roots using these wrappers must `provide { std.Unsafe }`.")
        gen.append("// ============================================================================")
        gen.append("")
        gen.extend(async_wrappers)
    if subclass_lines:
        gen.extend(subclass_lines)
    if raise_support_needed:
        gen.append("/// `NSError *` word slot: guarded plain ops write the error pointer here (0 = no error).")
        gen.append("@derive(Copy)")
        gen.append("@repr(C)")
        _record("markers", "RaiseErrSlot", RAISE_ERR_SLOT)
        gen.append(f"pub struct {RAISE_ERR_SLOT} {{")
        gen.append("    pub raw: u64,")
        gen.append("}")
        gen.append("")
        gen.append("/// Heap slot allocation for raise-trampoline ctx buffers (`posix_memalign` / `free`).")
        _record("services", "RaiseHeap", RAISE_HEAP_SVC)
        gen.append(f"pub extern service {RAISE_HEAP_SVC} {{")
        gen.append('    fn alloc(mut out: Option<std.ffi.Ptr<u8>>, align: std.ffi.CSize, size: std.ffi.CSize) -> i32 = "posix_memalign";')
        gen.append('    fn release(p: std.ffi.Ptr<u8>) = "free";')
        gen.append("}")
        gen.append("")
        gen.append("/// Word copy into/out of raise-trampoline ctx buffers (`memcpy`).")
        _record("services", "RaiseMem", RAISE_MEM_SVC)
        gen.append(f"pub extern service {RAISE_MEM_SVC} {{")
        gen.append('    fn copy_in(@ptr dst: [u64], src: std.ffi.Ptr<u8>, n: std.ffi.CSize) -> std.ffi.MutPtr<u8> = "memcpy";')
        gen.append('    fn copy_out(dst: std.ffi.Ptr<u8>, @ptr src: [u64], n: std.ffi.CSize) -> std.ffi.MutPtr<u8> = "memcpy";')
        gen.append("}")
        gen.append("")
    if makers:
        gen.append("/// Block makers: convert a pure Blood closure to an ObjC heap block.")
        gen.append("/// Block bodies must be pure (no service calls); captures are copyable values.")
        _record("services", "BlockMkGen", MAKER_SVC)
        gen.append(f"pub extern service {MAKER_SVC} {{")
        for fn_sig, closure_ty in sorted(makers.items()):
            gen.append('    @objc_block("repeatable")')
            gen.append(f"    fn {maker_name(fn_sig)}(f: {closure_ty}) -> objc.ObjcBlock<{fn_sig}>;")
        gen.append("}")
        gen.append("")
    if once_makers:
        gen.append("/// Once-block makers for async completion companions: single-shot heap blocks")
        gen.append("/// capturing copyable values; bodies call a named retain-write helper.")
        _record("services", "BlockMkOnceGen", MAKER_ONCE_SVC)
        gen.append(f"pub extern service {MAKER_ONCE_SVC} {{")
        for fn_sig, closure_ty in sorted(once_makers.items()):
            gen.append('    @objc_block("once")')
            gen.append(f"    fn {maker_name(fn_sig, prefix=MAKER_ONCE_PREFIX)}(f: {closure_ty}) -> objc.OnceBlock<{fn_sig}>;")
        gen.append("}")
        gen.append("")

    if async_factory_needed:
        gen.append("/// C factory for custom-queue async sessions (`async_bridge.m`): creates an")
        gen.append("/// `NSURLSession` (default configuration, serial `NSOperationQueue` delegate")
        gen.append("/// queue) entirely on the C side and returns it +0 (autoreleased) as a raw")
        gen.append("/// word; `custom_queue` begin wrappers mint the `Id` view from it.")
        gen.append("pub extern service AsyncSessionFactory {")
        gen.append(f'    fn nsurlsession_custom_queue_session() -> u64 = "{async_factory_symbol}";')
        gen.append("}")
        gen.append("")

    os.makedirs(args.out_dir, exist_ok=True)
    with open(os.path.join(args.out_dir, "gen.blood"), "w") as f:
        f.write("\n".join(gen))
    with open(os.path.join(args.out_dir, "coverage.json"), "w") as f:
        json.dump(coverage, f, indent=2)
    if bridges:
        bridge_src = (
            "// GENERATED by gen/apple/python/gen_blood_objc.py — do not edit by hand.\n"
            "// C bridges for ArrayView (`:count:`) methods: plain-extern ops\n"
            "// cannot use @objc for these (selector colon-count rule), so each\n"
            "// forwards to the pointer+count selector exactly as mbt-objc2's\n"
            "// pack functions do. Compiled MRC (no ARC): class-factory (+0)\n"
            "// returns are autoreleased; init/new (+1) returns pass through.\n"
            "#import <Foundation/Foundation.h>\n"
            "#import <objc/runtime.h>\n"
            "#include <stdint.h>\n"
            + ("#include <dlfcn.h>\n" if const_ops else "")
            + "\n"
            + "\n\n".join(bridges) + "\n"
        )
        with open(os.path.join(args.out_dir, "bridge.m"), "w") as f:
            f.write(bridge_src)

    if bridge_c_fns:
        cheaders = [
            "// GENERATED by gen/apple/python/gen_blood_objc.py — do not edit by hand.",
            "// Pack bridges for tuple-return / object-Out methods. MRC (no -fobjc-arc);",
            "// @try/@catch lanes: on exception out fields stay zeroed, return word 0.",
            "#import <Foundation/Foundation.h>",
            "#include <stdint.h>",
            "#include <stddef.h>",
            "",
        ]
        # AppKit receivers/lane types (classes + delegate protocols used as
        # casts, e.g. NSDragOperation) are declared in AppKit.h, not
        # Foundation.h. Specs that link AppKit (frameworks) get the extra
        # import; Foundation-only specs are byte-identical.
        if "AppKit" in ((spec.get("package") or {}).get("frameworks") or []):
            cheaders.insert(4, "#import <AppKit/AppKit.h>")
        if "UIKit" in ((spec.get("package") or {}).get("frameworks") or []):
            cheaders.insert(4, "#import <UIKit/UIKit.h>")
        if "bits_f64" in bridge_c_helpers:
            cheaders.append("static inline double blood_bits_f64(uint64_t w) { union { uint64_t u; double d; } v; v.u = w; return v.d; }")
        if "f64_bits" in bridge_c_helpers:
            cheaders.append("static inline uint64_t blood_f64_bits(double d) { union { uint64_t u; double d; } v; v.d = d; return v.u; }")
        if "bits_f32" in bridge_c_helpers:
            cheaders.append("static inline float blood_bits_f32(uint64_t w) { union { uint64_t u; float f; } v; v.u = (uint32_t)w; return v.f; }")
        if "f32_bits" in bridge_c_helpers:
            cheaders.append("static inline uint32_t blood_f32_bits(float f) { union { uint64_t u; float f; } v; v.f = f; return (uint32_t)v.u; }")
        if bridge_c_helpers:
            cheaders.append("")
        ctext = "\n".join(cheaders) + "\n\n".join(bridge_c_structs.values()) + "\n\n" + "\n\n".join(bridge_c_fns) + "\n"
        _cpath = os.path.join(args.out_dir, "bridge_out.m")
        _cold = open(_cpath).read() if os.path.exists(_cpath) else None
        if _cold != ctext:
            with open(_cpath, "w") as f:
                f.write(ctext)

    if subclass_c_text is not None:
        with open(os.path.join(args.out_dir, "subclass_bridge.m"), "w") as f:
            f.write(subclass_c_text)

    if async_factory_needed:
        _async_bridge_src = (
            "// GENERATED by gen/apple/python/gen_blood_objc.py — do not edit by hand.\n"
            "// C factory for custom-queue async sessions: an `NSURLSession` with the\n"
            "// default configuration and a serial `NSOperationQueue` delegate queue,\n"
            "// so completion handlers fire on a BACKGROUND queue (never the main\n"
            "// runloop). Compiled MRC (no ARC): the class-factory (+0) session is\n"
            "// returned autoreleased-ready (+0); the queue (+1) is released after the\n"
            "// session retains it. NOTE: this SDK names the configuration factory\n"
            "// `defaultSessionConfiguration` (class property); `defaultConfiguration`\n"
            "// is unrecognized at runtime (probed: NSInvalidArgumentException).\n"
            "#import <Foundation/Foundation.h>\n\n"
            f"void *{async_factory_symbol}(void) {{\n"
            "  NSOperationQueue *queue = [[NSOperationQueue alloc] init];\n"
            "  [queue setMaxConcurrentOperationCount:1];\n"
            "  NSURLSessionConfiguration *config = [NSURLSessionConfiguration defaultSessionConfiguration];\n"
            "  NSURLSession *session = [NSURLSession sessionWithConfiguration:config delegate:nil delegateQueue:queue];\n"
            "  [queue release];\n"
            "  return session;\n"
            "}\n"
        )
        with open(os.path.join(args.out_dir, "async_bridge.m"), "w") as f:
            f.write(_async_bridge_src)

    pkg = spec["package"]
    deps = ", ".join(f'Dep {{ name: "{d}", allow_ffi: true }}' for d in pkg["deps"])
    sym_lines = ",\n            ".join(f'"{s}"' for s in symbols)
    _fw = list(pkg.get("frameworks") or [])
    if bridge_c_fns and not _fw:
        _fw = ["Foundation"]
    if bridges and "Foundation" not in _fw:
        _fw.append("Foundation")
    if subclasses_spec and "Foundation" not in _fw:
        _fw.append("Foundation")
    if async_factory_needed and "Foundation" not in _fw:
        _fw.append("Foundation")
    macos_block = ""
    if _fw or bridges or subclasses_spec:
        macos_block = "        macos: Link {\n"
        _csrc = (["bridge.m"] if bridges else []) + (["bridge_out.m"] if bridge_c_fns else []) + (["subclass_bridge.m"] if subclasses_spec else []) + (["async_bridge.m"] if async_factory_needed else [])
        if _csrc:
            macos_block += "            c_sources: [" + ", ".join(f'"{c}"' for c in _csrc) + "]\n"
        if _fw:
            macos_block += "            frameworks: [" + ", ".join(f'"{f}"' for f in _fw) + "]\n"
        macos_block += "        }\n"
    manifest = f"""/// GENERATED by gen/apple/python/gen_blood_objc.py — do not edit by hand.
Package {{
    name: "{pkg['name']}"
    version: "0.1.0"
    entry: "{pkg['entry']}"
    deps: [{deps}]
    ffi: Ffi {{
        symbols: [
            {sym_lines},
        ]
{macos_block}    }}
}}
"""
    with open(os.path.join(args.out_dir, "package.blood"), "w") as f:
        f.write(manifest)

    emitted = sum(1 for c in coverage if c["status"].startswith("emitted"))
    own = sum(1 for c in coverage if c["status"] in ("emitted", "emitted-guarded", "emitted-bridge"))
    inh = sum(1 for c in coverage if "inherited" in c["status"])
    if args.rename_map_out:
        _rm = dict(_RENAME_MAP)
        _rm["collisions"] = _RENAME_COLLISIONS
        with open(args.rename_map_out, "w") as f:
            json.dump(_rm, f, indent=2, sort_keys=True)
    if _RENAME_COLLISIONS:
        print(f"rename collisions={len(_RENAME_COLLISIONS)}")
        for _c in _RENAME_COLLISIONS:
            print(f"  collision {_c['service']}.{_c['display']} (legacy {_c['legacy_op']}) -> {_c['renamed']}")
    print(f"parsed={len(parsed)} emitted={emitted} (own={own} inherited={inh}) skipped(own)={sum(1 for c in coverage if c['status']=='skipped')} makers={len(makers)} raise_support={raise_support_needed} bridges={len(bridge_c_fns)} subclasses={len(subclasses_spec)}")
    reasons = Counter(c["reason"] for c in coverage if c["status"] == "skipped")
    for r, n in reasons.most_common():
        print(f"  skip {n:4d}  {r}")


if __name__ == "__main__":
    main()