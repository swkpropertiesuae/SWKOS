import Foundation
import Darwin
import Capacitor
import Security
import CryptoKit
import LocalAuthentication
import CoreLocation
import UIKit
import Network

private final class NoRedirectSessionDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        // Never follow redirects when transmitting x-swk-session tokens.
        completionHandler(nil)
    }
}

/// Unified iOS native security, Secure Enclave/Keychain EC P-256 device key,
/// FaceID/TouchID gate, verified CoreLocation fix, and Field Duty background uploader.
@objc(SwkSecurePlugin)
public class SwkSecurePlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "SwkSecurePlugin"
    public let jsName = "SwkSecure"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "secureSet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secureGet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "secureRemove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getOrCreateDeviceKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signDeviceChallenge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deviceInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "integrity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "biometricAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "biometricAuth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "telemetry", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getFix", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startDuty", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopDuty", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isPushConfigured", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ensureNotificationChannels", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumeLaunchRoute", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startCallAudioService", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopCallAudioService", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printPage", returnType: CAPPluginReturnPromise),
    ]

    private let keychainService = "ae.swkproperties.os.secure"
    private let ecSeAccount = "swk_device_ec_p256_se_v1"
    private let ecRawAccount = "swk_device_ec_p256_raw_v1"

    private let locationManager = CLLocationManager()
    private let pathMonitor = NWPathMonitor()
    private let networkQueue = DispatchQueue(label: "ae.swkproperties.os.network")
    private let networkLock = NSLock()
    private var _currentNetworkType = "Online"

    private let noRedirectDelegate = NoRedirectSessionDelegate()
    private lazy var dutySession: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.timeoutIntervalForRequest = 15
        cfg.timeoutIntervalForResource = 20
        return URLSession(configuration: cfg, delegate: noRedirectDelegate, delegateQueue: nil)
    }()

    private var pendingFixCalls: [CAPPluginCall] = []
    private var pendingDutyStart: (call: CAPPluginCall, sid: Int, serverUrl: String, token: String, devId: String)?
    private var dutyGeneration: Int64 = 0
    private var isFlushing = false
    private var dutyActive = false
    private var dutySessionId = -1
    private var dutyServerUrl = ""
    private var dutyToken = ""
    private var dutyDeviceId = ""
    private var pendingPoints: [[String: Any]] = []
    private var pointSeq: Int64 = 0
    private static var pendingLaunchRoute: String?

    private func readNetworkType() -> String {
        networkLock.lock()
        defer { networkLock.unlock() }
        return _currentNetworkType
    }

    private func writeNetworkType(_ value: String) {
        networkLock.lock()
        _currentNetworkType = value
        networkLock.unlock()
    }

    public override func load() {
        UIDevice.current.isBatteryMonitoringEnabled = true
        DispatchQueue.main.async {
            self.locationManager.delegate = self
            self.locationManager.desiredAccuracy = kCLLocationAccuracyBest
        }
        pathMonitor.pathUpdateHandler = { [weak self] path in
            guard let self = self else { return }
            let next: String
            if path.status != .satisfied {
                next = "Offline"
            } else if path.usesInterfaceType(.wifi) {
                next = "Wi-Fi"
            } else if path.usesInterfaceType(.cellular) {
                next = "Cellular"
            } else if path.usesInterfaceType(.wiredEthernet) {
                next = "Ethernet"
            } else {
                next = "Online"
            }
            self.writeNetworkType(next)
        }
        pathMonitor.start(queue: networkQueue)
    }

    deinit {
        pathMonitor.cancel()
        dutySession.invalidateAndCancel()
    }

    static func setPendingLaunchRoute(_ route: String?) {
        guard let raw = route?.trimmingCharacters(in: .whitespacesAndNewlines),
              raw.hasPrefix("/"),
              !raw.hasPrefix("//"),
              !raw.hasPrefix("/api/"),
              raw != "/api",
              !raw.contains("\\"),
              !raw.contains("..") else {
            pendingLaunchRoute = nil
            return
        }
        pendingLaunchRoute = raw
    }

    // MARK: - Keychain Secret Storage
    private func keychainSet(account: String, data: Data) -> Bool {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var attrs = query
        attrs[kSecValueData as String] = data
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(attrs as CFDictionary, nil) == errSecSuccess
    }

    private func keychainGet(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }
        return result as? Data
    }

    private func keychainRemove(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }

    @objc func secureSet(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let val = call.getString("value"),
              let data = val.data(using: .utf8) else {
            call.reject("key and value required")
            return
        }
        if keychainSet(account: "kv:" + key, data: data) {
            call.resolve()
        } else {
            call.reject("secure_store_failed")
        }
    }

    @objc func secureGet(_ call: CAPPluginCall) {
        let key = call.getString("key") ?? ""
        if let data = keychainGet(account: "kv:" + key), let str = String(data: data, encoding: .utf8) {
            call.resolve(["value": str])
        } else {
            call.resolve(["value": NSNull()])
        }
    }

    @objc func secureRemove(_ call: CAPPluginCall) {
        let key = call.getString("key") ?? ""
        keychainRemove(account: "kv:" + key)
        call.resolve()
    }

    // MARK: - EC P-256 Device Key & IEEE P1363 Signing
    private enum DeviceKeyHandle {
        case secureEnclave(SecureEnclave.P256.Signing.PrivateKey)
        case softwareKeychain(P256.Signing.PrivateKey)

        var publicRawRepresentation: Data {
            switch self {
            case .secureEnclave(let k): return k.publicKey.rawRepresentation
            case .softwareKeychain(let k): return k.publicKey.rawRepresentation
            }
        }

        func sign(_ data: Data) throws -> Data {
            switch self {
            case .secureEnclave(let k): return try k.signature(for: data).rawRepresentation
            case .softwareKeychain(let k): return try k.signature(for: data).rawRepresentation
            }
        }
    }

    private func ensureDeviceKey() throws -> DeviceKeyHandle {
        #if !targetEnvironment(simulator)
        if SecureEnclave.isAvailable {
            if let blob = keychainGet(account: ecSeAccount),
               let existing = try? SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: blob) {
                return .secureEnclave(existing)
            }
            if let created = try? SecureEnclave.P256.Signing.PrivateKey() {
                guard keychainSet(account: ecSeAccount, data: created.dataRepresentation) else {
                    throw NSError(domain: "SwkSecure", code: -1, userInfo: [NSLocalizedDescriptionKey: "keychain_persist_failed"])
                }
                return .secureEnclave(created)
            }
        }
        #endif
        if let blob = keychainGet(account: ecRawAccount),
           let existing = try? P256.Signing.PrivateKey(rawRepresentation: blob) {
            return .softwareKeychain(existing)
        }
        let created = P256.Signing.PrivateKey()
        guard keychainSet(account: ecRawAccount, data: created.rawRepresentation) else {
            throw NSError(domain: "SwkSecure", code: -1, userInfo: [NSLocalizedDescriptionKey: "keychain_persist_failed"])
        }
        return .softwareKeychain(created)
    }

    private func b64Url(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private func jwkDict(from rawPub: Data) -> [String: String] {
        let x = rawPub.subdata(in: 0..<32)
        let y = rawPub.subdata(in: 32..<64)
        return [
            "kty": "EC",
            "crv": "P-256",
            "x": b64Url(x),
            "y": b64Url(y),
        ]
    }

    @objc func getOrCreateDeviceKey(_ call: CAPPluginCall) {
        do {
            let handle = try ensureDeviceKey()
            call.resolve(jwkDict(from: handle.publicRawRepresentation))
        } catch {
            call.reject("device_key_unavailable")
        }
    }

    @objc func signDeviceChallenge(_ call: CAPPluginCall) {
        guard let message = call.getString("message"), !message.isEmpty,
              let data = message.data(using: .utf8) else {
            call.reject("message required")
            return
        }
        do {
            let handle = try ensureDeviceKey()
            let p1363Sig = try handle.sign(data)
            call.resolve([
                "pub": jwkDict(from: handle.publicRawRepresentation),
                "sig": b64Url(p1363Sig),
            ])
        } catch {
            call.reject("device_sign_failed")
        }
    }

    // MARK: - Device Info, Integrity & Biometrics
    @objc func deviceInfo(_ call: CAPPluginCall) {
        let vendorId = UIDevice.current.identifierForVendor?.uuidString ?? "UNKNOWN"
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "3.1.0"
        call.resolve([
            "device_id": "SWK-IOS-" + vendorId,
            "device_name": "Apple " + UIDevice.current.model,
            "os_version": "iOS " + UIDevice.current.systemVersion,
            "app_version": version,
        ])
    }

    private func isDebuggerAttached() -> Bool {
        var info = kinfo_proc()
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        var size = MemoryLayout<kinfo_proc>.stride
        let rc = sysctl(&mib, UInt32(mib.count), &info, &size, nil, 0)
        guard rc == 0 else { return false }
        return (info.kp_proc.p_flag & P_TRACED) != 0
    }

    @objc func integrity(_ call: CAPPluginCall) {
        #if targetEnvironment(simulator)
        let isSimulator = true
        #else
        let isSimulator = false
        #endif
        var jailbroken = false
        let paths = [
            "/Applications/Cydia.app",
            "/Applications/Sileo.app",
            "/Applications/Zebra.app",
            "/Library/MobileSubstrate/MobileSubstrate.dylib",
            "/bin/bash",
            "/usr/sbin/sshd",
            "/var/jb",
            "/var/jb/usr/bin/ssh",
        ]
        for p in paths where FileManager.default.fileExists(atPath: p) {
            jailbroken = true
        }
        call.resolve([
            "debuggable": isSimulator || isDebuggerAttached(),
            "rooted": jailbroken,
            "emulator": isSimulator,
        ])
    }

    @objc func biometricAvailable(_ call: CAPPluginCall) {
        let ctx = LAContext()
        var err: NSError?
        let available = ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err)
        call.resolve(["available": available])
    }

    @objc func biometricAuth(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Unlock SWK Properties OS"
        DispatchQueue.main.async {
            let ctx = LAContext()
            var err: NSError?
            guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else {
                call.reject("biometric_unavailable")
                return
            }
            ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, authErr in
                if ok {
                    call.resolve(["verified": true])
                } else {
                    call.reject(authErr?.localizedDescription ?? "auth_cancelled")
                }
            }
        }
    }

    @objc func telemetry(_ call: CAPPluginCall) {
        let level = UIDevice.current.batteryLevel
        let pct = level >= 0 ? Int((level * 100.0).rounded()) : -1
        let state = UIDevice.current.batteryState
        let charging = state == .charging || state == .full
        call.resolve([
            "battery_pct": pct,
            "is_charging": charging,
            "network_type": readNetworkType(),
            "duty_service_running": dutyActive,
        ])
    }

    private func isSimulatedLocation(_ loc: CLLocation) -> Bool {
        if #available(iOS 15.0, *) {
            if let src = loc.sourceInformation {
                return src.isSimulatedBySoftware || src.isProducedByAccessory
            }
        }
        return false
    }

    // MARK: - CoreLocation Fix & Background Field Duty
    @objc func getFix(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let status = self.locationManager.authorizationStatus
            if status == .notDetermined {
                let first = self.pendingFixCalls.isEmpty
                self.pendingFixCalls.append(call)
                if first {
                    self.locationManager.requestWhenInUseAuthorization()
                }
                return
            }
            guard status == .authorizedWhenInUse || status == .authorizedAlways else {
                call.reject("location_permission_required")
                return
            }
            let first = self.pendingFixCalls.isEmpty
            self.pendingFixCalls.append(call)
            if first {
                self.locationManager.requestLocation()
            }
        }
    }

    private func activateDutyTracking(
        sid: Int,
        serverUrl: String,
        token: String,
        devId: String,
        status: CLAuthorizationStatus
    ) {
        dutyGeneration += 1
        dutySessionId = sid
        dutyServerUrl = serverUrl
        dutyToken = token
        dutyDeviceId = devId
        dutyActive = true
        locationManager.distanceFilter = 15
        locationManager.pausesLocationUpdatesAutomatically = false
        locationManager.allowsBackgroundLocationUpdates = (status == .authorizedAlways || status == .authorizedWhenInUse)
        locationManager.startUpdatingLocation()
    }

    private func stopDutyInternal(notifyEnded: Bool = false) {
        dutyGeneration += 1
        if let prev = pendingDutyStart {
            pendingDutyStart = nil
            prev.call.resolve(["started": false, "reason": "cancelled"])
        }
        dutyActive = false
        dutySessionId = -1
        dutyToken = ""
        isFlushing = false
        pendingPoints.removeAll()
        locationManager.allowsBackgroundLocationUpdates = false
        locationManager.stopUpdatingLocation()
        if notifyEnded {
            notifyListeners("swkDutyEnded", data: ["reason": "server_ended"])
        }
    }

    @objc func startDuty(_ call: CAPPluginCall) {
        let sid = call.getInt("sessionId") ?? -1
        let serverUrl = (call.getString("serverUrl") ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
        let token = call.getString("sessionToken") ?? ""
        let devId = call.getString("deviceId") ?? ""

        guard sid > 0 else {
            call.resolve(["started": false, "reason": "invalid_session"])
            return
        }
        guard !token.isEmpty else {
            call.resolve(["started": false, "reason": "not_signed_in"])
            return
        }
        guard isAllowedServer(serverUrl) else {
            call.resolve(["started": false, "reason": "insecure_server"])
            return
        }

        DispatchQueue.main.async {
            let status = self.locationManager.authorizationStatus
            if status == .notDetermined {
                if let prev = self.pendingDutyStart {
                    prev.call.resolve(["started": false, "reason": "cancelled"])
                }
                self.pendingDutyStart = (call, sid, serverUrl, token, devId)
                self.locationManager.requestAlwaysAuthorization()
                return
            }
            guard status == .authorizedWhenInUse || status == .authorizedAlways else {
                call.resolve(["started": false, "reason": "location_permission_required"])
                return
            }
            if status == .authorizedWhenInUse {
                // Request upgrade from WhenInUse (e.g. from prior getFix) to Always for locked-screen duty.
                self.locationManager.requestAlwaysAuthorization()
            }
            self.activateDutyTracking(sid: sid, serverUrl: serverUrl, token: token, devId: devId, status: status)
            call.resolve(["started": true])
        }
    }

    @objc func stopDuty(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let remaining = self.pendingPoints
            let sid = self.dutySessionId
            let srv = self.dutyServerUrl
            let tok = self.dutyToken
            let dev = self.dutyDeviceId
            self.stopDutyInternal(notifyEnded: false)
            guard !remaining.isEmpty, sid > 0, !tok.isEmpty, self.isAllowedServer(srv) else {
                call.resolve()
                return
            }
            self.flushFinalBatches(
                ArraySlice(remaining),
                sessionId: sid,
                serverUrl: srv,
                token: tok,
                deviceId: dev
            ) {
                call.resolve()
            }
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let st = manager.authorizationStatus
        if !pendingFixCalls.isEmpty {
            if st == .authorizedWhenInUse || st == .authorizedAlways {
                manager.requestLocation()
            } else if st != .notDetermined {
                let queued = pendingFixCalls
                pendingFixCalls.removeAll()
                for c in queued { c.reject("location_permission_required") }
            }
        }
        if let queuedDuty = pendingDutyStart, st != .notDetermined {
            pendingDutyStart = nil
            if st == .authorizedAlways || st == .authorizedWhenInUse {
                if st == .authorizedWhenInUse {
                    manager.requestAlwaysAuthorization()
                }
                activateDutyTracking(
                    sid: queuedDuty.sid,
                    serverUrl: queuedDuty.serverUrl,
                    token: queuedDuty.token,
                    devId: queuedDuty.devId,
                    status: st
                )
                queuedDuty.call.resolve(["started": true])
            } else {
                queuedDuty.call.resolve(["started": false, "reason": "location_permission_required"])
            }
        }
        if dutyActive && (st == .authorizedAlways || st == .authorizedWhenInUse) {
            manager.allowsBackgroundLocationUpdates = true
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last, loc.horizontalAccuracy >= 0 else { return }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let isMock = isSimulatedLocation(loc)

        if !pendingFixCalls.isEmpty {
            let queued = pendingFixCalls
            pendingFixCalls.removeAll()
            var out: [String: Any] = [
                "lat": loc.coordinate.latitude,
                "lng": loc.coordinate.longitude,
                "accuracy": max(1.0, loc.horizontalAccuracy),
                "capturedAt": iso.string(from: loc.timestamp),
                "mock": isMock,
            ]
            if loc.speed >= 0 { out["speed_mps"] = loc.speed }
            if loc.course >= 0 && loc.course <= 360 { out["heading"] = loc.course }
            for c in queued { c.resolve(out) }
        }

        if dutyActive && dutySessionId > 0 && !dutyToken.isEmpty {
            // Skip coarse GPS fixes > 150m client-side so server validation does not reject or stall batches.
            guard loc.horizontalAccuracy <= 150.0 else { return }
            pointSeq += 1
            let level = UIDevice.current.batteryLevel
            let batteryPct = level >= 0 ? Int((level * 100.0).rounded()) : nil
            var pt: [String: Any] = [
                "lat": loc.coordinate.latitude,
                "lng": loc.coordinate.longitude,
                "accuracy_m": max(1, Int(loc.horizontalAccuracy.rounded())),
                "is_mock": isMock,
                "recorded_at": iso.string(from: loc.timestamp),
                "idempotency_key": "fgps-ios-\(dutySessionId)-\(pointSeq)-\(Int(loc.timestamp.timeIntervalSince1970 * 1000))",
            ]
            if loc.speed >= 0 { pt["speed_mps"] = loc.speed }
            if loc.course >= 0 && loc.course <= 360 { pt["heading"] = loc.course }
            if let b = batteryPct { pt["battery_pct"] = b }

            pendingPoints.append(pt)
            if pendingPoints.count > 500 {
                pendingPoints.removeFirst(pendingPoints.count - 500)
            }
            flushDutyPoints()
        }
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if !pendingFixCalls.isEmpty {
            let queued = pendingFixCalls
            pendingFixCalls.removeAll()
            for c in queued { c.reject("no_fix") }
        }
    }

    private func buildPingRequest(
        points: [[String: Any]],
        sessionId: Int,
        serverUrl: String,
        token: String,
        deviceId: String
    ) -> URLRequest? {
        guard isAllowedServer(serverUrl),
              let url = URL(string: serverUrl + "/api/field-gps/pings") else { return nil }
        let nowMs = Date().timeIntervalSince1970
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]

        var anyReplay = false
        let preparedBatch: [[String: Any]] = points.map { pt in
            var copy = pt
            if let recStr = pt["recorded_at"] as? String,
               let recDate = iso.date(from: recStr),
               (nowMs - recDate.timeIntervalSince1970) > 240.0 {
                copy["offline_replay"] = true
                anyReplay = true
            }
            return copy
        }

        var payload: [String: Any] = [
            "field_session_id": sessionId,
            "network_type": readNetworkType(),
            "points": preparedBatch,
        ]
        if anyReplay { payload["offline_replay"] = true }
        if !deviceId.isEmpty { payload["device_id"] = deviceId }

        guard let body = try? JSONSerialization.data(withJSONObject: payload) else { return nil }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("mobile", forHTTPHeaderField: "x-swk-client")
        req.setValue(token, forHTTPHeaderField: "x-swk-session")
        req.httpBody = body
        return req
    }

    private func flushFinalBatches(
        _ slice: ArraySlice<[String: Any]>,
        sessionId: Int,
        serverUrl: String,
        token: String,
        deviceId: String,
        completion: @escaping () -> Void
    ) {
        if slice.isEmpty {
            completion()
            return
        }
        let batch = Array(slice.prefix(50))
        let rest = slice.dropFirst(50)
        guard let req = buildPingRequest(
            points: batch,
            sessionId: sessionId,
            serverUrl: serverUrl,
            token: token,
            deviceId: deviceId
        ) else {
            completion()
            return
        }
        dutySession.dataTask(with: req) { [weak self] _, response, _ in
            guard let self = self,
                  let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode) else {
                completion()
                return
            }
            self.flushFinalBatches(
                rest,
                sessionId: sessionId,
                serverUrl: serverUrl,
                token: token,
                deviceId: deviceId,
                completion: completion
            )
        }.resume()
    }

    private func flushDutyPoints() {
        guard !isFlushing, dutyActive, !pendingPoints.isEmpty, isAllowedServer(dutyServerUrl), !dutyToken.isEmpty else {
            return
        }
        let gen = dutyGeneration
        let rawSlice = Array(pendingPoints.prefix(50))
        let batchKeys = Set(rawSlice.compactMap { $0["idempotency_key"] as? String })
        guard let req = buildPingRequest(
            points: rawSlice,
            sessionId: dutySessionId,
            serverUrl: dutyServerUrl,
            token: dutyToken,
            deviceId: dutyDeviceId
        ) else { return }

        isFlushing = true
        dutySession.dataTask(with: req) { [weak self] data, response, _ in
            DispatchQueue.main.async {
                guard let self = self, self.dutyGeneration == gen else { return }
                self.isFlushing = false
                guard let http = response as? HTTPURLResponse else { return }

                if (200..<300).contains(http.statusCode) {
                    self.pendingPoints.removeAll { pt in
                        guard let k = pt["idempotency_key"] as? String else { return false }
                        return batchKeys.contains(k)
                    }
                    if !self.pendingPoints.isEmpty && self.dutyActive {
                        self.flushDutyPoints()
                    }
                } else if http.statusCode == 401 || http.statusCode == 403 || http.statusCode == 404 || http.statusCode == 422 {
                    self.stopDutyInternal(notifyEnded: true)
                } else if http.statusCode == 400 {
                    let errMsg = data.flatMap { String(data: $0, encoding: .utf8) }?.lowercased() ?? ""
                    if errMsg.contains("no active field duty") || errMsg.contains("ended") || errMsg.contains("expired") {
                        self.stopDutyInternal(notifyEnded: true)
                    } else {
                        // Drop non-retryable payload errors (e.g. coarse accuracy or timestamp skew) so new fixes flush.
                        self.pendingPoints.removeAll { pt in
                            guard let k = pt["idempotency_key"] as? String else { return false }
                            return batchKeys.contains(k)
                        }
                        if !self.pendingPoints.isEmpty && self.dutyActive {
                            self.flushDutyPoints()
                        }
                    }
                }
            }
        }.resume()
    }

    private func isAllowedServer(_ url: String) -> Bool {
        guard let comps = URLComponents(string: url),
              comps.user == nil,
              comps.password == nil,
              comps.query == nil,
              comps.fragment == nil,
              let scheme = comps.scheme?.lowercased(),
              let host = comps.host?.lowercased(),
              !host.isEmpty else {
            return false
        }
        if scheme == "https" {
            let portOk = comps.port == nil || comps.port == 443
            return portOk && host == "os.swk.properties"
        }
        #if DEBUG
        if scheme == "http" {
            return host == "localhost" || host == "127.0.0.1"
        }
        #endif
        return false
    }

    @objc func isPushConfigured(_ call: CAPPluginCall) {
        call.resolve(["configured": true])
    }

    @objc func ensureNotificationChannels(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func consumeLaunchRoute(_ call: CAPPluginCall) {
        let r = Self.pendingLaunchRoute
        Self.pendingLaunchRoute = nil
        call.resolve(["route": r as Any])
    }

    @objc func startCallAudioService(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func stopCallAudioService(_ call: CAPPluginCall) {
        call.resolve()
    }

    // MARK: - Files & printing
    // WKWebView ignores <a download> on blob: URLs and window.print(). The web layer
    // (src/web/lib/nativeShell.ts) routes those through these two methods instead.

    private static let maxSaveBytes = 60 * 1024 * 1024

    static func safeFileName(_ raw: String?) -> String {
        var name = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if let slash = name.lastIndex(where: { $0 == "/" || $0 == "\\" }) {
            name = String(name[name.index(after: slash)...])
        }
        let banned = CharacterSet(charactersIn: ":*?\"<>|").union(.controlCharacters)
        name = String(name.unicodeScalars.map { banned.contains($0) ? "_" : Character($0) })
        while name.hasPrefix(".") { name.removeFirst() }
        if name.isEmpty { name = "SWK-document" }
        if name.count > 120 { name = String(name.suffix(120)) }
        return name
    }

    private func presentingController() -> UIViewController? {
        var top = bridge?.viewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }

    /// Saves a file the web app produced and opens the iOS share sheet
    /// (Save to Files, AirDrop, Print, Mail, open in Numbers/Excel/Books).
    @objc func saveFile(_ call: CAPPluginCall) {
        guard var b64 = call.getString("base64"), !b64.isEmpty else {
            call.reject("file_empty")
            return
        }
        if b64.hasPrefix("data:"), let comma = b64.firstIndex(of: ",") {
            b64 = String(b64[b64.index(after: comma)...])
        }
        guard let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters), !data.isEmpty else {
            call.reject("file_decode_failed")
            return
        }
        if data.count > Self.maxSaveBytes {
            call.reject("file_too_large")
            return
        }
        let fileName = Self.safeFileName(call.getString("fileName"))
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("swk-share", isDirectory: true)
        let url = dir.appendingPathComponent(fileName)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            if FileManager.default.fileExists(atPath: url.path) {
                try FileManager.default.removeItem(at: url)
            }
            try data.write(to: url, options: [.atomic, .completeFileProtection])
        } catch {
            call.reject("file_save_failed")
            return
        }
        DispatchQueue.main.async {
            guard let presenter = self.presentingController() else {
                call.reject("file_save_failed")
                return
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = presenter.view
                pop.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY - 80, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                // The share sheet has finished with its own copy; do not leave client documents in tmp.
                try? FileManager.default.removeItem(at: url)
                _ = completed
            }
            presenter.present(sheet, animated: true) {
                call.resolve(["saved": false, "location": "share", "fileName": fileName, "opened": true])
            }
        }
    }

    /// Prints (or saves as PDF) whatever the WebView is showing, via the system print sheet.
    @objc func printPage(_ call: CAPPluginCall) {
        let jobName = Self.safeFileName(call.getString("jobName") ?? "SWK OS document")
        DispatchQueue.main.async {
            guard let webView = self.bridge?.webView, UIPrintInteractionController.isPrintingAvailable else {
                call.reject("print_unavailable")
                return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = jobName
            info.outputType = .general
            let controller = UIPrintInteractionController.shared
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            if UIDevice.current.userInterfaceIdiom == .pad, let view = self.bridge?.viewController?.view {
                controller.present(from: CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1), in: view, animated: true, completionHandler: nil)
            } else {
                controller.present(animated: true, completionHandler: nil)
            }
            call.resolve()
        }
    }
}
