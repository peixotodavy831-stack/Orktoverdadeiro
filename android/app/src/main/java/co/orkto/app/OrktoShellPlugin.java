package co.orkto.app;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Funções nativas pequenas que o site do ORKTO usa quando roda dentro do app Android.
 * No site, ficam em window.Capacitor.Plugins.OrktoShell (veja src/lib/native-shell.ts).
 *
 * - info: diz se as notificações push estão configuradas nesta APK (google-services.json).
 * - haptic: vibração leve ao trocar de aba.
 * - setSystemBars: pinta a faixa da barra de status e da barra de navegação com a cor do tema.
 * - printHtml: abre a impressão do Android (inclui "Salvar como PDF") para orçamentos.
 * - saveFile: salva um arquivo (PDF, foto, planilha) em Downloads e abre com o app certo,
 *   porque o WebView não baixa arquivos gerados pelo site sozinho.
 */
@CapacitorPlugin(name = "OrktoShell")
public class OrktoShellPlugin extends Plugin {

    private static final int MAX_FILE_BYTES = 25 * 1024 * 1024;

    @PluginMethod
    public void info(PluginCall call) {
        JSObject ret = new JSObject();
        int googleAppId = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        ret.put("pushConfigured", googleAppId != 0);
        ret.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    /** Vibração leve do próprio sistema (respeita a configuração do aparelho). */
    @PluginMethod
    public void haptic(PluginCall call) {
        boolean confirm = "confirm".equals(call.getString("kind", "tick"));
        getActivity().runOnUiThread(() -> {
            View view = getActivity().getWindow().getDecorView();
            int constant = confirm && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? HapticFeedbackConstants.CONFIRM
                : HapticFeedbackConstants.CLOCK_TICK;
            view.performHapticFeedback(constant);
            call.resolve();
        });
    }

    @PluginMethod
    public void setSystemBars(PluginCall call) {
        String colorValue = call.getString("color", "#0B0B0B");
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", true));
        int color;
        try {
            color = Color.parseColor(colorValue);
        } catch (IllegalArgumentException e) {
            call.reject("INVALID_COLOR");
            return;
        }
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            View decor = window.getDecorView();
            // Com edge-to-edge o Capacitor afasta o site das barras com padding; o que aparece
            // atrás da barra de status e da barra de gestos é o fundo da janela.
            decor.setBackgroundColor(color);
            WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(window, decor);
            controller.setAppearanceLightStatusBars(!dark);
            controller.setAppearanceLightNavigationBars(!dark);
            call.resolve();
        });
    }

    /** Mantém a WebView de impressão viva até o Android terminar de ler o documento. */
    private WebView printWebView;

    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = call.getString("html");
        String jobName = safeName(call.getString("jobName", "ORKTO"));
        if (html == null || html.isEmpty()) {
            call.reject("EMPTY_DOCUMENT");
            return;
        }
        getActivity().runOnUiThread(() -> {
            WebView webView = new WebView(getActivity());
            // Documento estático: sem JavaScript, sem acesso a arquivos.
            webView.getSettings().setJavaScriptEnabled(false);
            webView.getSettings().setAllowFileAccess(false);
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    PrintManager printManager = (PrintManager) getActivity().getSystemService(android.content.Context.PRINT_SERVICE);
                    if (printManager == null) {
                        call.reject("PRINT_UNAVAILABLE");
                        return;
                    }
                    PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                    printManager.print(jobName, adapter, new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                    call.resolve();
                }
            });
            printWebView = webView;
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String data = call.getString("data");
        String filename = safeName(call.getString("filename", "arquivo"));
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (data == null || data.isEmpty()) {
            call.reject("EMPTY_FILE");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("INVALID_FILE");
            return;
        }
        if (bytes.length > MAX_FILE_BYTES) {
            call.reject("FILE_TOO_LARGE");
            return;
        }
        try {
            Uri uri;
            String savedTo;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/ORKTO");
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("MEDIASTORE_INSERT_FAILED");
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) throw new IllegalStateException("MEDIASTORE_OPEN_FAILED");
                    out.write(bytes);
                }
                savedTo = "downloads";
            } else {
                // Android 8 e 9: sem permissão de armazenamento, guarda no cache e abre/compartilha.
                File dir = new File(getContext().getCacheDir(), "orkto-downloads");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("CACHE_DIR_FAILED");
                File file = new File(dir, filename);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                savedTo = "app";
            }
            boolean opened = open(uri, mimeType);
            JSObject ret = new JSObject();
            ret.put("savedTo", savedTo);
            ret.put("opened", opened);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("SAVE_FAILED", e);
        }
    }

    private boolean open(Uri uri, String mimeType) {
        Intent view = new Intent(Intent.ACTION_VIEW);
        view.setDataAndType(uri, mimeType);
        view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(view);
            return true;
        } catch (ActivityNotFoundException e) {
            // Nenhum app abre esse tipo: oferece compartilhar (WhatsApp, Drive, e-mail...).
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mimeType);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, null);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getContext().startActivity(chooser);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    static String safeName(String name) {
        String cleaned = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (cleaned.isEmpty() || cleaned.equals(".") || cleaned.equals("..")) cleaned = "arquivo";
        return cleaned.length() > 120 ? cleaned.substring(cleaned.length() - 120) : cleaned;
    }
}
