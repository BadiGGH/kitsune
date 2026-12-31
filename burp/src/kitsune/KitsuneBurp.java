package kitsune;

import burp.api.montoya.BurpExtension;
import burp.api.montoya.MontoyaApi;
import burp.api.montoya.core.Annotations;
import burp.api.montoya.core.HighlightColor;
import burp.api.montoya.core.Registration;
import burp.api.montoya.http.message.HttpHeader;
import burp.api.montoya.http.message.requests.HttpRequest;
import burp.api.montoya.proxy.ProxyHttpRequestResponse;
import burp.api.montoya.proxy.http.InterceptedRequest;
import burp.api.montoya.proxy.http.InterceptedResponse;
import burp.api.montoya.proxy.http.ProxyRequestHandler;
import burp.api.montoya.proxy.http.ProxyRequestReceivedAction;
import burp.api.montoya.proxy.http.ProxyRequestToBeSentAction;
import burp.api.montoya.proxy.http.ProxyResponseHandler;
import burp.api.montoya.proxy.http.ProxyResponseReceivedAction;
import burp.api.montoya.proxy.http.ProxyResponseToBeSentAction;
import java.awt.Color;
import java.awt.Component;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.GridLayout;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.swing.BorderFactory;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JCheckBox;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.SwingUtilities;
import javax.swing.border.EmptyBorder;

/**
 * Kitsune Highlighter (Burp Suite / Montoya API).
 *
 * Reads the X-Kitsune-Color request header added by the browser extension,
 * highlights the matching Proxy history entry with the same color, and (by
 * default) strips all X-Kitsune-* headers before the request leaves Burp.
 */
public class KitsuneBurp implements BurpExtension {
    private static final String PREF_HIGHLIGHT = "kitsune.highlight";
    private static final String PREF_STRIP = "kitsune.strip";
    private static final String HEADER_PREFIX = "x-kitsune-";

    private MontoyaApi api;
    private volatile boolean highlightEnabled = true;
    private volatile boolean stripHeaders = true;

    /** Colors seen on requests, waiting for their response (keyed by message id). */
    private final Map<Integer, HighlightColor> pendingColors = new ConcurrentHashMap<>();

    private final List<Registration> registrations = new ArrayList<>();
    private volatile boolean unloading = false;
    private volatile Thread rescanThread;

    private JCheckBox highlightBox;
    private JCheckBox stripBox;
    private JButton rescanButton;
    private JLabel statusLabel;

    @Override
    public void initialize(MontoyaApi api) {
        this.api = api;
        api.extension().setName("Kitsune Highlighter");

        Boolean savedHighlight = api.persistence().preferences().getBoolean(PREF_HIGHLIGHT);
        Boolean savedStrip = api.persistence().preferences().getBoolean(PREF_STRIP);
        highlightEnabled = savedHighlight == null || savedHighlight;
        stripHeaders = savedStrip == null || savedStrip;

        Registration requestRegistration = api.proxy().registerRequestHandler(new ProxyRequestHandler() {
            @Override
            public ProxyRequestReceivedAction handleRequestReceived(InterceptedRequest request) {
                return ProxyRequestReceivedAction.continueWith(request);
            }

            @Override
            public ProxyRequestToBeSentAction handleRequestToBeSent(InterceptedRequest request) {
                return onRequestToBeSent(request);
            }
        });
        if (requestRegistration != null) registrations.add(requestRegistration);

        Registration responseRegistration = api.proxy().registerResponseHandler(new ProxyResponseHandler() {
            @Override
            public ProxyResponseReceivedAction handleResponseReceived(InterceptedResponse response) {
                return onResponseReceived(response);
            }

            @Override
            public ProxyResponseToBeSentAction handleResponseToBeSent(InterceptedResponse response) {
                return ProxyResponseToBeSentAction.continueWith(response);
            }
        });
        if (responseRegistration != null) registrations.add(responseRegistration);

        try {
            Registration tabRegistration = api.userInterface().registerSuiteTab("Kitsune", buildUi());
            if (tabRegistration != null) registrations.add(tabRegistration);
        } catch (Exception e) {
            api.logging().logToError("Could not register UI tab: " + e);
        }

        api.extension().registerUnloadingHandler(this::onUnload);

        api.logging().logToOutput("Kitsune loaded - reading " + ColorMapper.HEADER_NAME
                + " on proxied requests (highlighting " + (highlightEnabled ? "on" : "off")
                + ", header stripping " + (stripHeaders ? "on" : "off") + ").");
    }

    /* ------------------------------------------------------------------ */
    /* Proxy handling                                                      */
    /* ------------------------------------------------------------------ */

    private ProxyRequestToBeSentAction onRequestToBeSent(InterceptedRequest request) {
        HighlightColor color = null;
        try {
            color = ColorMapper.fromHeaderValue(findHeaderValue(request, ColorMapper.HEADER_NAME));
            if (color != null && request.messageId() >= 0) {
                if (pendingColors.size() > 4096) pendingColors.clear();
                pendingColors.put(request.messageId(), color);
            }

            if (!stripHeaders || !hasKitsuneHeader(request)) {
                return ProxyRequestToBeSentAction.continueWith(request);
            }

            HttpRequest cleaned = request;
            List<HttpHeader> headers = request.headers();
            for (HttpHeader header : headers) {
                if (isKitsuneHeader(header.name())) {
                    cleaned = cleaned.withRemovedHeader(header.name());
                }
            }

            Annotations annotations = request.annotations();
            if (color != null && highlightEnabled) {
                annotations.setHighlightColor(color);
            }
            return ProxyRequestToBeSentAction.continueWith(cleaned, annotations);
        } catch (Exception e) {
            api.logging().logToError("Error while processing proxied request: " + e);
            return ProxyRequestToBeSentAction.continueWith(request);
        }
    }

    private ProxyResponseReceivedAction onResponseReceived(InterceptedResponse response) {
        try {
            HighlightColor color = pendingColors.remove(response.messageId());
            if (color == null) {
                color = ColorMapper.fromHeaderValue(findHeaderValue(response.initiatingRequest(), ColorMapper.HEADER_NAME));
            }
            if (color == null) {
                color = ColorMapper.fromHeaderValue(findHeaderValue(response.request(), ColorMapper.HEADER_NAME));
            }

            if (color != null && highlightEnabled) {
                Annotations annotations = response.annotations();
                annotations.setHighlightColor(color);
                return ProxyResponseReceivedAction.continueWith(response, annotations);
            }
        } catch (Exception e) {
            api.logging().logToError("Error while processing proxied response: " + e);
        }
        return ProxyResponseReceivedAction.continueWith(response);
    }

    private static boolean isKitsuneHeader(String name) {
        return name != null && name.toLowerCase(Locale.ROOT).startsWith(HEADER_PREFIX);
    }

    private static boolean hasKitsuneHeader(HttpRequest request) {
        if (request == null) return false;
        for (HttpHeader header : request.headers()) {
            if (isKitsuneHeader(header.name())) return true;
        }
        return false;
    }

    private static String findHeaderValue(HttpRequest request, String wantedName) {
        if (request == null) return null;
        for (HttpHeader header : request.headers()) {
            if (header.name().equalsIgnoreCase(wantedName)) return header.value();
        }
        return null;
    }

    /* ------------------------------------------------------------------ */
    /* UI                                                                  */
    /* ------------------------------------------------------------------ */

    private JComponent buildUi() {
        JPanel root = new JPanel();
        root.setLayout(new BoxLayout(root, BoxLayout.Y_AXIS));
        root.setBorder(new EmptyBorder(16, 16, 16, 16));

        JLabel title = new JLabel("Kitsune Highlighter");
        title.setFont(title.getFont().deriveFont(Font.BOLD, 18f));
        addLeft(root, title);

        JLabel intro = new JLabel("<html>Colors Proxy history entries to match the tab color "
                + "picked in the Kitsune browser extension.</html>");
        addLeft(root, Box.createVerticalStrut(6));
        addLeft(root, intro);
        addLeft(root, Box.createVerticalStrut(14));

        highlightBox = new JCheckBox("Highlight matching requests in Proxy history", highlightEnabled);
        highlightBox.addActionListener(e -> {
            highlightEnabled = highlightBox.isSelected();
            api.persistence().preferences().setBoolean(PREF_HIGHLIGHT, highlightEnabled);
        });
        addLeft(root, highlightBox);

        stripBox = new JCheckBox("Remove X-Kitsune-* headers before forwarding", stripHeaders);
        stripBox.addActionListener(e -> {
            stripHeaders = stripBox.isSelected();
            api.persistence().preferences().setBoolean(PREF_STRIP, stripHeaders);
        });
        addLeft(root, stripBox);
        addLeft(root, Box.createVerticalStrut(16));

        JLabel legendTitle = new JLabel("Color legend");
        legendTitle.setFont(legendTitle.getFont().deriveFont(Font.BOLD, 13f));
        addLeft(root, legendTitle);
        addLeft(root, Box.createVerticalStrut(6));
        addLeft(root, buildLegend());
        addLeft(root, Box.createVerticalStrut(16));

        rescanButton = new JButton("Rescan existing Proxy history");
        rescanButton.addActionListener(e -> startRescan());
        addLeft(root, rescanButton);
        addLeft(root, Box.createVerticalStrut(10));

        statusLabel = new JLabel("Waiting for requests with an X-Kitsune-Color header.");
        addLeft(root, statusLabel);

        root.setAlignmentY(Component.TOP_ALIGNMENT);
        try {
            api.userInterface().applyThemeToComponent(root);
        } catch (Exception e) {
            // theme is cosmetic only
        }
        return root;
    }

    private JComponent buildLegend() {
        // Keep in sync with browser/common/colors.js and ColorMapper.
        String[][] entries = {
            {"Red", "#ef5a63", "red"},
            {"Orange", "#ff9f43", "orange"},
            {"Yellow", "#f2cc4d", "yellow"},
            {"Green", "#45c486", "green"},
            {"Cyan", "#3bc9d4", "cyan"},
            {"Blue", "#5b8def", "blue"},
            {"Pink", "#f472b6", "pink"},
            {"Purple", "#a78bfa", "magenta"},
            {"Gray", "#9aa3b2", "gray"},
        };

        JPanel grid = new JPanel(new GridLayout(0, 3, 10, 6));
        grid.setOpaque(false);
        grid.setAlignmentX(Component.LEFT_ALIGNMENT);
        grid.setMaximumSize(new Dimension(Integer.MAX_VALUE, 96));

        for (String[] entry : entries) {
            JPanel item = new JPanel(new FlowLayout(FlowLayout.LEFT, 6, 0));
            item.setOpaque(false);

            JLabel chip = new JLabel();
            chip.setOpaque(true);
            chip.setBackground(Color.decode(entry[1]));
            chip.setPreferredSize(new Dimension(14, 14));
            chip.setBorder(BorderFactory.createLineBorder(new Color(0, 0, 0, 60)));

            JLabel text = new JLabel(entry[0] + " → " + entry[2]);
            item.add(chip);
            item.add(text);
            grid.add(item);
        }
        return grid;
    }

    private static void addLeft(JPanel panel, Component component) {
        if (component instanceof JComponent) {
            ((JComponent) component).setAlignmentX(Component.LEFT_ALIGNMENT);
        }
        panel.add(component);
    }

    private void onUnload() {
        unloading = true;
        Thread worker = rescanThread;
        if (worker != null) worker.interrupt();
        for (Registration registration : registrations) {
            try {
                if (registration != null && registration.isRegistered()) registration.deregister();
            } catch (Exception e) {
                api.logging().logToError("Error while unregistering Kitsune component: " + e);
            }
        }
        registrations.clear();
        pendingColors.clear();
    }

    private void startRescan() {
        Thread existing = rescanThread;
        if (existing != null && existing.isAlive()) return;

        if (rescanButton != null) rescanButton.setEnabled(false);
        if (statusLabel != null) statusLabel.setText("Scanning existing Proxy history...");

        Thread worker = new Thread(() -> {
            try {
                int count = rescanHistory();
                if (!unloading && !Thread.currentThread().isInterrupted()) {
                    api.logging().logToOutput("Rescanned Proxy history: highlighted " + count + " item(s).");
                    SwingUtilities.invokeLater(() -> {
                        if (!unloading && statusLabel != null) {
                            statusLabel.setText(
                                    "Highlighted " + count + " existing history item" + (count == 1 ? "" : "s") + ".");
                        }
                    });
                }
            } catch (Throwable error) {
                api.logging().logToError("Error while rescanning Proxy history: " + error, error);
                SwingUtilities.invokeLater(() -> {
                    if (!unloading && statusLabel != null) {
                        statusLabel.setText("Rescan failed. Check the extension error log.");
                    }
                });
            } finally {
                SwingUtilities.invokeLater(() -> {
                    if (!unloading && rescanButton != null) rescanButton.setEnabled(true);
                });
                rescanThread = null;
            }
        }, "Kitsune-history-rescan");
        worker.setDaemon(true);
        rescanThread = worker;
        worker.start();
    }

    /**
     * Re-applies highlights to existing Proxy history entries based on the
     * original request headers. Runs on a background thread.
     */
    private int rescanHistory() {
        int count = 0;

        List<ProxyHttpRequestResponse> matches = api.proxy().history(item -> {
            if (item == null) return false;
            String raw = findHeaderValue(item.request(), ColorMapper.HEADER_NAME);
            if (raw == null) raw = findHeaderValue(item.finalRequest(), ColorMapper.HEADER_NAME);
            return raw != null;
        });

        for (ProxyHttpRequestResponse item : matches) {
            if (unloading || Thread.currentThread().isInterrupted()) break;
            String raw = findHeaderValue(item.request(), ColorMapper.HEADER_NAME);
            if (raw == null) raw = findHeaderValue(item.finalRequest(), ColorMapper.HEADER_NAME);
            HighlightColor color = ColorMapper.fromHeaderValue(raw);
            if (color != null) {
                item.annotations().setHighlightColor(color);
                count++;
            }
        }
        return count;
    }
}
