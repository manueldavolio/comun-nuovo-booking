import WebKit

final class TapController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(TapNavigation())
        webView?.allowsBackForwardNavigationGestures = true
    }
}

@objc(TapNavigation)
final class TapNavigation: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TapNavigation"
    let jsName = "TapNavigation"
    let pluginMethods: [CAPPluginMethod] = []

    override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url,
              url.user == nil, url.password == nil, let scheme = url.scheme?.lowercased()
        else { return true }
        if scheme == "https", url.host?.lowercased() == "__TAP_HOST__",
           (url.port ?? 443) == 443 {
            if navigationAction.targetFrame == nil {
                // Per i link interni con target blank riusa la stessa sessione.
                webView?.load(navigationAction.request)
                return true
            }
            return false
        }
        // Mantiene la gestione standard di Capacitor per gli URL locali e il browser esterno.
        if ["capacitor", "https", "http", "mailto", "tel", "maps"].contains(scheme) { return nil }
        return true
    }
}
