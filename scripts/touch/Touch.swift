import XCTest
/// Runs the lines of the file STEPS on the app APP.
final class Touch: XCTestCase {
    func testSteps() throws {
        let env = ProcessInfo.processInfo.environment
        let app = XCUIApplication(bundleIdentifier: env["APP"]!)
        if env["FRESH"] == "1" { app.launch() } else { app.activate() }
        func at(_ x: String, _ y: String) -> XCUICoordinate {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: Double(x)!, dy: Double(y)!))
        }
        for line in try String(contentsOfFile: env["STEPS"]!, encoding: .utf8).split(separator: "\n") {
            let w = line.split(separator: " ").map(String.init)
            let rest = w.dropFirst().joined(separator: " ")
            switch w[0] {
            case "tap": at(w[1], w[2]).tap()
            case "double": at(w[1], w[2]).doubleTap()
            case "hover": at(w[1], w[2]).hover()
            case "click": at(w[1], w[2]).click()
            case "pinch":
                let by = Double(w[1])!
                app.descendants(matching: .any)[w.dropFirst(2).joined(separator: " ")].firstMatch.pinch(withScale: by, velocity: by > 1 ? 2 : -1)
            case "press": at(w[1], w[2]).press(forDuration: Double(w[3])!)
            case "drag": at(w[1], w[2]).press(forDuration: Double(w[5])!, thenDragTo: at(w[3], w[4]))
            case "lead": at(w[1], w[2]).press(forDuration: 0.1, thenDragTo: at(w[3], w[4]), withVelocity: .slow, thenHoldForDuration: Double(w[5])!)
            case "swipe": at(w[1], w[2]).press(forDuration: 0.02, thenDragTo: at(w[3], w[4]), withVelocity: .fast, thenHoldForDuration: 0)
            // What the system shows for the first time takes some seconds.
            case "find": let e = app.descendants(matching: .any)[rest].firstMatch; _ = e.waitForExistence(timeout: 20); e.tap()
            // The same on what VoiceOver calls so, wherever it is: a long press, two taps, and aside to the left.
            case "hold_on": app.descendants(matching: .any)[rest].firstMatch.press(forDuration: 1.2)
            case "twice": app.descendants(matching: .any)[rest].firstMatch.doubleTap()
            case "aside":
                let e = app.descendants(matching: .any)[rest].firstMatch, from = e.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5))
                from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: -110, dy: 0)))
            case "part": app.descendants(matching: .image).matching(NSPredicate(format: "label BEGINSWITH %@", rest)).firstMatch.tap()
            // The questions of the system belong to another program. Any other step would say no to them first.
            case "answer": XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons[rest].firstMatch.tap()
            // The banner of a notification, and with a long press its buttons. Then `answer` presses one of them.
            case "notice", "unfold":
                let banner = XCUIApplication(bundleIdentifier: "com.apple.springboard").descendants(matching: .any).matching(NSPredicate(format: "identifier == 'NotificationShortLookView' AND label CONTAINS %@", rest)).firstMatch
                XCTAssertTrue(banner.waitForExistence(timeout: 30), "no notification says \(rest)")
                if w[0] == "notice" { banner.tap() }
                // An iPad unfolds it when it is drawn down.
                else if UIDevice.current.userInterfaceIdiom == .pad { banner.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.1, thenDragTo: banner.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: 0, dy: 300))) }
                else { banner.press(forDuration: 1.5) }
            // Another keyboard on the screen, until its Return key says so.
            case "keys":
                // The first time the system tells about it, over the keys.
                let told = app.buttons["Continue"].firstMatch
                if told.exists { told.tap() }
                // After a while the button leads back to the one before. Pressed several times at once it leads on.
                var tries = 0
                while !app.keyboards.buttons[rest].firstMatch.waitForExistence(timeout: 2) {
                    tries += 1
                    if tries > 6 { XCTFail("no keyboard whose Return says \(rest)"); return }
                    let next = app.buttons["Next keyboard"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                    for _ in 0..<tries { next.tap() }
                }
            case "spell": for c in rest { app.keyboards.keys[String(c)].firstMatch.tap() }
            case "stop": app.terminate()
            case "type": app.typeText(rest.replacingOccurrences(of: "\\n", with: "\n"))
            case "key":
                let parts = w[1].components(separatedBy: "+")
                let named: [String: XCUIKeyboardKey] = ["tab": .tab, "return": .return, "escape": .escape, "space": .space, "delete": .delete, "forwardDelete": .forwardDelete,
                    "up": .upArrow, "down": .downArrow, "left": .leftArrow, "right": .rightArrow, "home": .home, "end": .end, "pageUp": .pageUp, "pageDown": .pageDown,
                    // XCTest presses the one before, seen with Xcode 27.2.
                    "f1": .F2, "f2": .F3, "f5": .F6, "f10": .F11, "f11": .F12]
                let held: [String: XCUIElement.KeyModifierFlags] = ["cmd": .command, "ctrl": .control, "alt": .option, "shift": .shift]
                let flags = parts.dropLast().reduce(into: XCUIElement.KeyModifierFlags()) { $0.formUnion(held[$1]!) }
                if let k = named[parts.last!] { app.typeKey(k, modifierFlags: flags) } else { app.typeKey(parts.last!, modifierFlags: flags) }
            case "hold":
                let kinds: [String: XCUIElement.KeyModifierFlags] = ["cmd": .command, "ctrl": .control, "alt": .option, "shift": .shift]
                XCUIElement.perform(withKeyModifiers: kinds[w[1]]!) { Thread.sleep(forTimeInterval: Double(w[2])!) }
            case "wait": Thread.sleep(forTimeInterval: Double(w[1])!)
            case "home": XCUIDevice.shared.press(.home)
            case "back": app.activate()
            case "turn": XCUIDevice.shared.orientation = w[1] == "left" ? .landscapeLeft : .portrait
            case "shot": try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: w[1]))
            case "desk": try XCUIApplication(bundleIdentifier: "com.apple.springboard").debugDescription.write(toFile: w[1], atomically: true, encoding: .utf8)
            case "tree": try app.debugDescription.write(toFile: w[1], atomically: true, encoding: .utf8)
            default: XCTFail("unknown: \(line)")
            }
        }
    }
}
