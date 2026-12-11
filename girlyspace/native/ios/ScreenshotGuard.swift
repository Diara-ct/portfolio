// GIRLYSPACE-SCREENSHOT-GUARD (marqueur utilisé par scripts/ios-native.js, ne pas supprimer)
//
// Module natif de l'app iPhone GirlySpace :
//  - « screenshot » : envoyé à la page juste après une capture d'écran (iOS ne permet pas de l'empêcher,
//    mais permet de la détecter : la page prévient alors l'autrice de la story) ;
//  - « recording » : envoyé quand l'enregistrement / la recopie de l'écran démarre ou s'arrête
//    (la page masque alors la story pendant toute la durée de l'enregistrement).

import UIKit
import Capacitor

@objc(ScreenshotGuardPlugin)
public class ScreenshotGuardPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ScreenshotGuardPlugin"
    public let jsName = "ScreenshotGuard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isCaptured", returnType: CAPPluginReturnPromise)
    ]

    public override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(didTakeScreenshot),
                                               name: UIApplication.userDidTakeScreenshotNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(captureChanged),
                                               name: UIScreen.capturedDidChangeNotification, object: nil)
    }

    deinit { NotificationCenter.default.removeObserver(self) }

    private var screenIsCaptured: Bool {
        if let screen = bridge?.viewController?.view.window?.windowScene?.screen { return screen.isCaptured }
        return UIScreen.main.isCaptured
    }

    @objc private func didTakeScreenshot() {
        notifyListeners("screenshot", data: [:])
    }

    @objc private func captureChanged() {
        DispatchQueue.main.async { self.notifyListeners("recording", data: ["captured": self.screenIsCaptured]) }
    }

    @objc func isCaptured(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["captured": self.screenIsCaptured]) }
    }
}

/// Contrôleur principal de l'app : enregistre le module ci-dessus auprès de Capacitor.
class GirlySpaceViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ScreenshotGuardPlugin())
    }
}
