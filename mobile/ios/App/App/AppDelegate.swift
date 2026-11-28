import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    private var privacyOverlay: UIView?
    private var isAppActive = true

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleScreenCaptureChange),
            name: UIScreen.capturedDidChangeNotification,
            object: nil
        )
        DispatchQueue.main.async {
            self.updatePrivacyOverlay()
        }
        return true
    }

    deinit {
        NotificationCenter.default.removeObserver(self, name: UIScreen.capturedDidChangeNotification, object: nil)
    }

    @objc private func handleScreenCaptureChange() {
        DispatchQueue.main.async {
            self.updatePrivacyOverlay()
        }
    }

    private func updatePrivacyOverlay() {
        // Mask App Switcher snapshots and active screen recording/mirroring so sensitive CRM & financial data stay hidden.
        let shouldMask = !isAppActive || UIScreen.main.isCaptured
        if shouldMask {
            guard let win = window, privacyOverlay == nil else { return }
            let blur = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterialDark))
            blur.frame = win.bounds
            blur.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            win.addSubview(blur)
            privacyOverlay = blur
        } else {
            privacyOverlay?.removeFromSuperview()
            privacyOverlay = nil
        }
    }

    func applicationWillResignActive(_ application: UIApplication) {
        isAppActive = false
        updatePrivacyOverlay()
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        isAppActive = true
        updatePrivacyOverlay()
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        NotificationCenter.default.post(
            name: .capacitorDidRegisterForRemoteNotifications,
            object: deviceToken
        )
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        NotificationCenter.default.post(
            name: .capacitorDidFailToRegisterForRemoteNotifications,
            object: error
        )
    }

    func application(
        _ app: UIApplication,
        open url: URL,
        options: [UIApplication.OpenURLOptionsKey: Any] = [:]
    ) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(
        _ application: UIApplication,
        continue userActivity: NSUserActivity,
        restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
    ) -> Bool {
        return ApplicationDelegateProxy.shared.application(
            application,
            continue: userActivity,
            restorationHandler: restorationHandler
        )
    }
}
