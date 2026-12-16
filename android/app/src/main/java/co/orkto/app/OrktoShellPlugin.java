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
import android.content.SharedPreferences;
import java.io.BufferedInputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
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

    // ---------- Atualização ao vivo das telas ----------
    // O app leva as telas dentro da APK. Quando o site publica uma versão nova, o app baixa o
    // pacote (zip), confere o SHA-256, descompacta em files/web/<versão> e passa a abrir dali.
    // Se o pacote novo não chegar a abrir 3 vezes seguidas, volta para as telas da APK.

    private static final String PREFS = "orkto_web";
    private static final int MAX_BUNDLE_BYTES = 40 * 1024 * 1024;

    private SharedPreferences webPrefs() {
        return getContext().getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE);
    }

    private long installedVersionCode() {
        try {
            android.content.pm.PackageInfo p = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private File webRoot() {
        return new File(getContext().getFilesDir(), "web");
    }

    @Override
    public void load() {
        try {
            SharedPreferences prefs = webPrefs();
            String version = prefs.getString("version", null);
            if (version == null) return;
            File dir = new File(webRoot(), version);
            boolean sameApk = prefs.getLong("apk", -1) == installedVersionCode();
            boolean good = prefs.getBoolean("good", false);
            int boots = prefs.getInt("boots", 0);
            if (!sameApk || !new File(dir, "index.html").isFile() || (!good && boots >= 3)) {
                discardWebBundle();
                return;
            }
            prefs.edit().putInt("boots", boots + 1).apply();
            getBridge().setServerBasePath(dir.getAbsolutePath());
        } catch (Exception ignored) {
            discardWebBundle();
        }
    }

    private void discardWebBundle() {
        webPrefs().edit().clear().apply();
        deleteRecursive(webRoot());
    }

    private static void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteRecursive(child);
        file.delete();
    }

    /** O JS chama quando a tela abriu bem: o pacote novo passa a ser considerado bom. */
    @PluginMethod
    public void markWebBundleGood(PluginCall call) {
        webPrefs().edit().putBoolean("good", true).putInt("boots", 0).apply();
        call.resolve();
    }

    /** Passa a abrir já o pacote baixado (recarrega a tela). */
    @PluginMethod
    public void applyWebBundle(PluginCall call) {
        String version = webPrefs().getString("version", null);
        File dir = version == null ? null : new File(webRoot(), version);
        if (dir == null || !new File(dir, "index.html").isFile()) {
            call.reject("NO_BUNDLE");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getBridge().setServerBasePath(dir.getAbsolutePath());
            call.resolve();
        });
    }

    @PluginMethod
    public void webBundleInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("version", webPrefs().getString("version", ""));
        ret.put("apk", installedVersionCode());
        call.resolve(ret);
    }

    /** Baixa, confere e descompacta o pacote. Vale na próxima abertura; apply=true recarrega já. */
    @PluginMethod
    public void stageWebBundle(PluginCall call) {
        final String url = call.getString("url");
        final String version = call.getString("version");
        final String sha256 = call.getString("sha256");
        final boolean apply = Boolean.TRUE.equals(call.getBoolean("apply", false));
        if (url == null || !url.startsWith("https://") || version == null || !version.matches("[A-Za-z0-9._-]{1,40}") || sha256 == null) {
            call.reject("INVALID_BUNDLE");
            return;
        }
        new Thread(() -> {
            File zip = new File(getContext().getCacheDir(), "web-bundle.zip");
            File target = new File(webRoot(), version);
            File temp = new File(webRoot(), version + ".tmp");
            try {
                deleteRecursive(temp);
                HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                if (connection.getResponseCode() != 200) throw new Exception("HTTP " + connection.getResponseCode());
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long total = 0;
                try (InputStream in = new BufferedInputStream(connection.getInputStream()); FileOutputStream out = new FileOutputStream(zip)) {
                    byte[] buffer = new byte[16384];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        total += read;
                        if (total > MAX_BUNDLE_BYTES) throw new Exception("TOO_BIG");
                        digest.update(buffer, 0, read);
                        out.write(buffer, 0, read);
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : digest.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equalsIgnoreCase(sha256)) throw new Exception("BAD_HASH");

                temp.mkdirs();
                String base = temp.getCanonicalPath() + File.separator;
                long unzipped = 0;
                try (ZipInputStream zin = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)))) {
                    ZipEntry entry;
                    while ((entry = zin.getNextEntry()) != null) {
                        File out = new File(temp, entry.getName());
                        if (!out.getCanonicalPath().startsWith(base)) throw new Exception("BAD_ENTRY");
                        if (entry.isDirectory()) { out.mkdirs(); continue; }
                        out.getParentFile().mkdirs();
                        try (FileOutputStream fos = new FileOutputStream(out)) {
                            byte[] buffer = new byte[16384];
                            int read;
                            while ((read = zin.read(buffer)) != -1) {
                                unzipped += read;
                                if (unzipped > MAX_BUNDLE_BYTES * 3L) throw new Exception("TOO_BIG");
                                fos.write(buffer, 0, read);
                            }
                        }
                    }
                }
                if (!new File(temp, "index.html").isFile()) throw new Exception("NO_INDEX");
                String previous = webPrefs().getString("version", null);
                deleteRecursive(target);
                if (!temp.renameTo(target)) throw new Exception("RENAME");
                webPrefs().edit().putString("version", version).putLong("apk", installedVersionCode())
                    .putBoolean("good", false).putInt("boots", 0).apply();
                if (previous != null && !previous.equals(version)) deleteRecursive(new File(webRoot(), previous));
                zip.delete();
                if (apply) {
                    getActivity().runOnUiThread(() -> getBridge().setServerBasePath(target.getAbsolutePath()));
                }
                call.resolve();
            } catch (Exception e) {
                deleteRecursive(temp);
                zip.delete();
                call.reject(e.getMessage() == null ? "STAGE_FAILED" : e.getMessage());
            }
        }).start();
    }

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
