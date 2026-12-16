package co.orkto.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

/**
 * Casca Android do ORKTO.
 *
 * O WebView só navega dentro do endereço do app (server.url do Capacitor).
 * Tudo o mais abre fora: WhatsApp (wa.me, whatsapp://), telefone (tel:), e-mail (mailto:)
 * e o login do Google, que o Google bloqueia dentro de WebView.
 *
 * O login com Google normalmente vem do site pelo plugin Browser (Custom Tab), que não passa
 * por aqui; o retorno co.orkto.app://auth-callback chega pelo intent-filter do manifesto.
 */
public class MainActivity extends BridgeActivity {

    /** Esquema do retorno do login com Google (co.orkto.app://auth-callback). */
    private static final String APP_SCHEME = "co.orkto.app";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin próprio (barras do sistema, salvar arquivos, saber se o push está ativo).
        registerPlugin(OrktoShellPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (shouldOpenOutside(uri)) {
                    openOutside(uri);
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }
        });
    }

    private boolean shouldOpenOutside(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        if (!scheme.equals("http") && !scheme.equals("https")) {
            // whatsapp://, tel:, mailto:, intent:// etc.
            return true;
        }
        // Download da APK nova: o WebView não baixa arquivos, o navegador do sistema sim.
        String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase();
        if (path.endsWith(".apk")) return true;
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        String appHost = appHost();
        if (host.isEmpty() || host.equals("localhost")) return false;
        return appHost == null || !host.equals(appHost);
    }

    private String appHost() {
        try {
            String serverUrl = bridge.getServerUrl();
            if (serverUrl != null) {
                String h = Uri.parse(serverUrl).getHost();
                if (h != null) return h.toLowerCase();
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private void openOutside(Uri uri) {
        try {
            Intent intent;
            if (APP_SCHEME.equalsIgnoreCase(uri.getScheme())) {
                // co.orkto.app://auth-callback é do próprio app: entrega para esta activity,
                // e o plugin App do Capacitor dispara appUrlOpen para o site concluir o login.
                intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.setPackage(getPackageName());
            } else if ("intent".equalsIgnoreCase(uri.getScheme())) {
                intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                intent.setSelector(null);
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            // Ex.: WhatsApp não instalado e link whatsapp:// — tenta a versão web.
            if ("whatsapp".equalsIgnoreCase(uri.getScheme())) {
                String text = uri.getQueryParameter("text");
                String phone = uri.getQueryParameter("phone");
                Uri web = Uri.parse("https://wa.me/" + (phone == null ? "" : phone)
                        + (text == null ? "" : "?text=" + Uri.encode(text)));
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, web).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Exception ignored) {
                }
            }
        } catch (Exception ignored) {
        }
    }
}
