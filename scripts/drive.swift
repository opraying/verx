// Uses a window of an app that runs, as a user would, without the pointer: through accessibility, and with keys while the app
// is in front. For what a test cannot reach, above all the panels of the system for files.
//
//   swiftc -O scripts/drive.swift -o .scratch/drive
//   .scratch/drive PID list                       every element that says something
//   .scratch/drive PID press "Open file…" [N]     the Nth of that name, from 0; below 0 from the end
//   .scratch/drive PID focus "Search" [N]         the keyboard goes there, for `keys`
//   .scratch/drive PID row "studio.json"          selects a row in the panel that is open
//   .scratch/drive PID keys GOTO WAIT ALL /a/path WAIT RETURN
//   .scratch/drive PID point 120,80 WAIT 120,300 [CLICK|RIGHT|DOWN|UP]   a pointer of its own, in points from the top left of its
//                                                 largest window, content and title bar; the one on the screen stays. Between DOWN and UP it drags
//   .scratch/drive PID windows                    their numbers, for `screencapture -o -l`
//
// Whoever starts it needs the right to accessibility in the settings of the system.
import AppKit

let args = CommandLine.arguments
guard args.count > 2, let pid = pid_t(args[1]) else { print("drive PID list|press|focus|row|keys|windows …"); exit(2) }
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 5)

func get(_ e: AXUIElement, _ key: String) -> Any? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, key as CFString, &v) == .success ? v : nil }
func children(_ e: AXUIElement) -> [AXUIElement] { get(e, "AXChildren") as? [AXUIElement] ?? [] }
func role(_ e: AXUIElement) -> String { get(e, "AXRole") as? String ?? "" }
func words(_ e: AXUIElement) -> [String] { ["AXTitle", "AXDescription", "AXValue"].compactMap { get(e, $0) as? String }.filter { !$0.isEmpty } }

/// Every element, the outer one first; not into the rows of a panel, of which there may be thousands.
func walk(_ e: AXUIElement, _ depth: Int = 0, _ see: (AXUIElement, String) -> Void) {
    let r = role(e)
    see(e, r)
    if depth < 40 && r != "AXOutline" { for c in children(e) { walk(c, depth + 1, see) } }
}

func says(_ e: AXUIElement, _ want: String, _ depth: Int = 0) -> Bool { words(e).contains(want) || depth < 7 && children(e).contains { says($0, want, depth + 1) } }

func row(_ want: String) -> Bool {
    var lists: [AXUIElement] = []
    walk(app) { e, r in if r == "AXOutline" { lists.append(e) } }
    for l in lists { for c in children(l) where role(c) == "AXRow" && says(c, want) { return AXUIElementSetAttributeValue(c, "AXSelected" as CFString, kCFBooleanTrue) == .success } }
    return false
}

let source = CGEventSource(stateID: .combinedSessionState)
func key(_ code: CGKeyCode, _ flags: CGEventFlags = [], _ text: String? = nil) {
    // What is typed goes to whoever is in front, so ask each time.
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { print("the app is not in front"); exit(1) }
    for down in [true, false] {
        let e = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down)!
        e.flags = flags
        if let t = text { let u = Array(t.utf16); e.keyboardSetUnicodeString(stringLength: u.count, unicodeString: u) }
        e.post(tap: .cghidEventTap)
        usleep(15000)
    }
}

switch args[2] {
case "list":
    walk(app) { e, r in let w = words(e); if !w.isEmpty { print(r, w.joined(separator: " | ")) } }
case "press":
    guard args.count > 3 else { exit(2) }
    var found: [AXUIElement] = []
    walk(app) { e, r in if r != "AXStaticText" && words(e).contains(args[3]) { found.append(e) } }
    let n = args.count > 4 ? Int(args[4]) ?? 0 : 0, i = n < 0 ? found.count + n : n
    guard found.indices.contains(i) else { print("there are \(found.count) of that name"); exit(1) }
    if AXUIElementPerformAction(found[i], "AXPress" as CFString) != .success { print("it cannot be pressed"); exit(1) }
case "focus":
    guard args.count > 3 else { exit(2) }
    var found: [AXUIElement] = []
    walk(app) { e, r in if r != "AXStaticText" && words(e).contains(args[3]) { found.append(e) } }
    let n = args.count > 4 ? Int(args[4]) ?? 0 : 0
    guard found.indices.contains(n) else { print("there are \(found.count) of that name"); exit(1) }
    if AXUIElementSetAttributeValue(found[n], "AXFocused" as CFString, kCFBooleanTrue) != .success { print("it does not take the keyboard"); exit(1) }
case "row":
    if args.count < 4 || !row(args[3]) { print("no such row"); exit(1) }
case "keys":
    if NSRunningApplication(processIdentifier: pid)?.isActive != true {
        AXUIElementSetAttributeValue(app, "AXFrontmost" as CFString, kCFBooleanTrue)
        usleep(800000)
    }
    for a in args.dropFirst(3) {
        switch a {
        case "GOTO": key(5, [.maskCommand, .maskShift])
        case "ALL": key(0, .maskCommand)
        case "SAVE": key(1, .maskCommand)
        case "SPACE": key(49)
        case "RETURN": key(36)
        case "ESC": key(53)
        case "TAB": key(48)
        case "UP": key(126)
        case "DOWN": key(125)
        case "LEFT": key(123)
        case "RIGHT": key(124)
        case "WAIT": usleep(1200000)
        default: for c in a { key(0, [], String(c)) }
        }
    }
case "point":
    // Events for this process only: the pointer of the user does not move. Without a window number they would be for nobody.
    let all = (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []).filter { $0[kCGWindowOwnerPID as String] as? pid_t == pid && $0[kCGWindowLayer as String] as? Int == 0 }
    func bounds(_ w: [String: Any]) -> CGRect { CGRect(dictionaryRepresentation: w[kCGWindowBounds as String] as! CFDictionary) ?? .zero }
    guard let w = all.max(by: { bounds($0).width * bounds($0).height < bounds($1).width * bounds($1).height }), let number = w[kCGWindowNumber as String] as? Int64 else { print("it has no window"); exit(1) }
    // The place in the window is what the place on the screen would be were the window at its top left: nobody here knows the window.
    let high = NSScreen.screens[0].frame.height
    var at = CGPoint.zero, held = false
    func send(_ kind: NSEvent.EventType) {
        let time = ProcessInfo.processInfo.systemUptime, clicks = kind == .mouseMoved ? 0 : 1
        let e = NSEvent.mouseEvent(with: kind, location: at, modifierFlags: [], timestamp: time, windowNumber: Int(number), context: nil, eventNumber: 0, clickCount: clicks, pressure: clicks == 0 ? 0 : 1)!.cgEvent!
        e.postToPid(pid)
        usleep(20000)
    }
    for a in args.dropFirst(3) {
        switch a {
        case "WAIT": usleep(400000)
        case "CLICK": send(.leftMouseDown); send(.leftMouseUp)
        case "RIGHT": send(.rightMouseDown); send(.rightMouseUp)
        case "DOWN": send(.leftMouseDown); held = true
        case "UP": send(.leftMouseUp); held = false
        default:
            let p = a.split(separator: ",").compactMap { Double($0) }
            guard p.count == 2 else { exit(2) }
            at = CGPoint(x: p[0], y: high - p[1])
            send(held ? .leftMouseDragged : .mouseMoved)
        }
    }
case "windows":
    for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? [] where w[kCGWindowOwnerPID as String] as? pid_t == pid {
        let b = w[kCGWindowBounds as String] as? [String: Double] ?? [:]
        print(w[kCGWindowNumber as String] ?? 0, Int(b["Width"] ?? 0), "x", Int(b["Height"] ?? 0))
    }
default: exit(2)
}
