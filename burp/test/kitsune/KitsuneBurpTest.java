package kitsune;

import burp.api.montoya.MontoyaApi;
import burp.api.montoya.core.Annotations;
import burp.api.montoya.core.HighlightColor;
import burp.api.montoya.core.Registration;
import burp.api.montoya.extension.Extension;
import burp.api.montoya.http.message.HttpHeader;
import burp.api.montoya.http.message.requests.HttpRequest;
import burp.api.montoya.http.message.responses.HttpResponse;
import burp.api.montoya.internal.MontoyaObjectFactory;
import burp.api.montoya.internal.ObjectFactoryLocator;
import burp.api.montoya.logging.Logging;
import burp.api.montoya.persistence.Preferences;
import burp.api.montoya.proxy.Proxy;
import burp.api.montoya.proxy.http.InterceptedRequest;
import burp.api.montoya.proxy.http.InterceptedResponse;
import burp.api.montoya.proxy.http.ProxyRequestHandler;
import burp.api.montoya.proxy.http.ProxyRequestReceivedAction;
import burp.api.montoya.proxy.http.ProxyRequestToBeSentAction;
import burp.api.montoya.proxy.http.ProxyResponseHandler;
import burp.api.montoya.proxy.http.ProxyResponseReceivedAction;
import burp.api.montoya.proxy.http.ProxyResponseToBeSentAction;
import burp.api.montoya.ui.UserInterface;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Exercise KitsuneBurp's proxy request/response handlers without launching Burp,
 * using dynamic proxies for the Montoya API interfaces it touches.
 */
public final class KitsuneBurpTest {
    private static int checks = 0;

    private KitsuneBurpTest() {}

    private static void check(boolean condition, String message) {
        checks++;
        if (!condition) throw new AssertionError(message);
    }

    private static void eq(Object actual, Object expected, String message) {
        checks++;
        if (actual != expected) {
            throw new AssertionError(message + ": expected " + expected + " but got " + actual);
        }
    }

    @SuppressWarnings("unchecked")
    private static <T> T proxy(Class<T> type, InvocationHandler handler) {
        InvocationHandler wrapped = (self, method, args) -> {
            if (method.getDeclaringClass() == Object.class) {
                switch (method.getName()) {
                    case "toString":
                        return "Proxy<" + type.getSimpleName() + ">";
                    case "hashCode":
                        return System.identityHashCode(self);
                    case "equals":
                        return self == args[0];
                    default:
                        break;
                }
            }
            return handler.invoke(self, method, args);
        };
        return type.cast(java.lang.reflect.Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, wrapped));
    }

    private static Annotations annotations(AtomicReference<HighlightColor> highlight) {
        return proxy(Annotations.class, (self, method, args) -> {
            switch (method.getName()) {
                case "setHighlightColor":
                    highlight.set((HighlightColor) args[0]);
                    return null;
                case "highlightColor":
                    return highlight.get();
                case "hasHighlightColor":
                    return highlight.get() != null;
                case "withHighlightColor":
                    highlight.set((HighlightColor) args[0]);
                    return self;
                case "notes":
                    return "";
                case "hasNotes":
                    return false;
                case "setNotes":
                    return null;
                default:
                    throw new UnsupportedOperationException("Annotations." + method.getName());
            }
        });
    }

    private static InterceptedRequest request(
            List<HttpHeader> headers, int messageId, AtomicReference<HighlightColor> highlight) {
        List<HttpHeader> copy = new ArrayList<>(headers);
        Annotations annotations = annotations(highlight);
        return proxy(InterceptedRequest.class, (self, method, args) -> {
            switch (method.getName()) {
                case "headers":
                    return new ArrayList<>(copy);
                case "hasHeader": {
                    String wanted = args[0] instanceof HttpHeader
                            ? ((HttpHeader) args[0]).name()
                            : String.valueOf(args[0]);
                    for (HttpHeader h : copy) {
                        if (h.name().equalsIgnoreCase(wanted)) return true;
                    }
                    return false;
                }
                case "headerValue": {
                    String wanted = String.valueOf(args[0]);
                    for (HttpHeader h : copy) {
                        if (h.name().equalsIgnoreCase(wanted)) return h.value();
                    }
                    return null;
                }
                case "withRemovedHeader": {
                    String wanted = args[0] instanceof HttpHeader
                            ? ((HttpHeader) args[0]).name()
                            : String.valueOf(args[0]);
                    List<HttpHeader> filtered = new ArrayList<>();
                    for (HttpHeader h : copy) {
                        if (!h.name().equalsIgnoreCase(wanted)) filtered.add(h);
                    }
                    return request(filtered, messageId, highlight);
                }
                case "messageId":
                    return messageId;
                case "annotations":
                    return annotations;
                default:
                    throw new UnsupportedOperationException("InterceptedRequest." + method.getName());
            }
        });
    }

    private static InterceptedResponse response(
            HttpRequest initiatingRequest,
            HttpRequest request,
            int messageId,
            AtomicReference<HighlightColor> highlight) {
        Annotations annotations = annotations(highlight);
        return proxy(InterceptedResponse.class, (self, method, args) -> {
            switch (method.getName()) {
                case "initiatingRequest":
                    return initiatingRequest;
                case "request":
                    return request;
                case "messageId":
                    return messageId;
                case "annotations":
                    return annotations;
                default:
                    throw new UnsupportedOperationException("InterceptedResponse." + method.getName());
            }
        });
    }

    private static Registration registration() {
        return proxy(Registration.class, (self, method, args) -> {
            switch (method.getName()) {
                case "isRegistered":
                    return true;
                case "deregister":
                    return null;
                default:
                    throw new UnsupportedOperationException("Registration." + method.getName());
            }
        });
    }

    private static HttpHeader header(String name, String value) {
        return proxy(HttpHeader.class, (self, method, args) -> {
            switch (method.getName()) {
                case "name":
                    return name;
                case "value":
                    return value;
                case "toString":
                    return name + ": " + value;
                default:
                    throw new UnsupportedOperationException("HttpHeader." + method.getName());
            }
        });
    }

    private static ProxyRequestToBeSentAction requestToBeSent(HttpRequest request, Annotations annotations) {
        return proxy(ProxyRequestToBeSentAction.class, (self, method, args) -> {
            switch (method.getName()) {
                case "request":
                    return request;
                case "annotations":
                    return annotations;
                case "action":
                    return null;
                default:
                    throw new UnsupportedOperationException("ProxyRequestToBeSentAction." + method.getName());
            }
        });
    }

    private static ProxyRequestReceivedAction requestReceived(HttpRequest request, Annotations annotations) {
        return proxy(ProxyRequestReceivedAction.class, (self, method, args) -> {
            switch (method.getName()) {
                case "request":
                    return request;
                case "annotations":
                    return annotations;
                case "action":
                    return null;
                default:
                    throw new UnsupportedOperationException("ProxyRequestReceivedAction." + method.getName());
            }
        });
    }

    private static ProxyResponseReceivedAction responseReceived(HttpResponse response, Annotations annotations) {
        return proxy(ProxyResponseReceivedAction.class, (self, method, args) -> {
            switch (method.getName()) {
                case "response":
                    return response;
                case "annotations":
                    return annotations;
                case "action":
                    return null;
                default:
                    throw new UnsupportedOperationException("ProxyResponseReceivedAction." + method.getName());
            }
        });
    }

    private static ProxyResponseToBeSentAction responseToBeSent(HttpResponse response, Annotations annotations) {
        return proxy(ProxyResponseToBeSentAction.class, (self, method, args) -> {
            switch (method.getName()) {
                case "response":
                    return response;
                case "annotations":
                    return annotations;
                case "action":
                    return null;
                default:
                    throw new UnsupportedOperationException("ProxyResponseToBeSentAction." + method.getName());
            }
        });
    }

    /** Minimal stand-in for Burp's internal MontoyaObjectFactory. */
    private static void installFactory() {
        MontoyaObjectFactory factory = proxy(MontoyaObjectFactory.class, (self, method, args) -> {
            switch (method.getName()) {
                case "httpHeader":
                    return header((String) args[0], (String) args[1]);
                case "requestFinalInterceptResultContinueWith": {
                    HttpRequest req = (HttpRequest) args[0];
                    Annotations ann = args.length > 1 ? (Annotations) args[1] : ((InterceptedRequest) args[0]).annotations();
                    return requestToBeSent(req, ann);
                }
                case "responseFinalInterceptResultContinueWith": {
                    HttpResponse resp = (HttpResponse) args[0];
                    Annotations ann = args.length > 1 ? (Annotations) args[1] : ((InterceptedResponse) resp).annotations();
                    return responseToBeSent(resp, ann);
                }
                case "requestInitialInterceptResultFollowUserRules": {
                    HttpRequest req = (HttpRequest) args[0];
                    Annotations ann = args.length > 1 ? (Annotations) args[1] : ((InterceptedRequest) args[0]).annotations();
                    return requestReceived(req, ann);
                }
                case "responseInitialInterceptResultFollowUserRules": {
                    HttpResponse resp = (HttpResponse) args[0];
                    Annotations ann = args.length > 1 ? (Annotations) args[1] : ((InterceptedResponse) resp).annotations();
                    return responseReceived(resp, ann);
                }
                default:
                    throw new UnsupportedOperationException("MontoyaObjectFactory." + method.getName());
            }
        });
        ObjectFactoryLocator.FACTORY = factory;
    }

    private static KitsuneBurp initialize() {
        AtomicReference<ProxyRequestHandler> requestHandler = new AtomicReference<>();
        AtomicReference<ProxyResponseHandler> responseHandler = new AtomicReference<>();
        AtomicReference<Boolean> highlightPref = new AtomicReference<>(null);
        AtomicReference<Boolean> stripPref = new AtomicReference<>(null);

        Extension extension = proxy(Extension.class, (self, method, args) -> {
            switch (method.getName()) {
                case "setName":
                    return null;
                case "registerUnloadingHandler":
                    return registration();
                default:
                    throw new UnsupportedOperationException("Extension." + method.getName());
            }
        });

        Preferences preferences = proxy(Preferences.class, (self, method, args) -> {
            switch (method.getName()) {
                case "getBoolean":
                    return args[0].equals("kitsune.highlight") ? highlightPref.get() : stripPref.get();
                case "setBoolean":
                    if (args[0].equals("kitsune.highlight")) highlightPref.set((Boolean) args[1]);
                    else stripPref.set((Boolean) args[1]);
                    return null;
                default:
                    throw new UnsupportedOperationException("Preferences." + method.getName());
            }
        });

        Proxy proxyApi = proxy(Proxy.class, (self, method, args) -> {
            switch (method.getName()) {
                case "registerRequestHandler":
                    requestHandler.set((ProxyRequestHandler) args[0]);
                    return registration();
                case "registerResponseHandler":
                    responseHandler.set((ProxyResponseHandler) args[0]);
                    return registration();
                default:
                    throw new UnsupportedOperationException("Proxy." + method.getName());
            }
        });

        UserInterface ui = proxy(UserInterface.class, (self, method, args) -> {
            switch (method.getName()) {
                case "registerSuiteTab":
                    return registration();
                case "applyThemeToComponent":
                    return null;
                default:
                    throw new UnsupportedOperationException("UserInterface." + method.getName());
            }
        });

        Logging logging = proxy(Logging.class, (self, method, args) -> {
            if (method.getName().startsWith("logTo")) return null;
            throw new UnsupportedOperationException("Logging." + method.getName());
        });

        MontoyaApi api = proxy(MontoyaApi.class, (self, method, args) -> {
            switch (method.getName()) {
                case "extension":
                    return extension;
                case "persistence": {
                    // api.persistence().preferences() -> Preferences
                    Object persistence = proxy(
                            burp.api.montoya.persistence.Persistence.class,
                            (s, m, a) -> {
                                if (m.getName().equals("preferences")) return preferences;
                                throw new UnsupportedOperationException("Persistence." + m.getName());
                            });
                    return persistence;
                }
                case "proxy":
                    return proxyApi;
                case "userInterface":
                    return ui;
                case "logging":
                    return logging;
                default:
                    throw new UnsupportedOperationException("MontoyaApi." + method.getName());
            }
        });

        KitsuneBurp extensionInstance = new KitsuneBurp();
        extensionInstance.initialize(api);

        HARNESS.requestHandler = requestHandler.get();
        HARNESS.responseHandler = responseHandler.get();
        HARNESS.extension = extensionInstance;
        return extensionInstance;
    }

    private static final class Harness {
        ProxyRequestHandler requestHandler;
        ProxyResponseHandler responseHandler;
        KitsuneBurp extension;
    }

    private static final Harness HARNESS = new Harness();

    private static void setPrivateBoolean(KitsuneBurp target, String field, boolean value) throws Exception {
        Field f = KitsuneBurp.class.getDeclaredField(field);
        f.setAccessible(true);
        f.setBoolean(target, value);
    }

    private static List<HttpHeader> headers(String... pairs) {
        List<HttpHeader> list = new ArrayList<>();
        for (int i = 0; i < pairs.length; i += 2) list.add(header(pairs[i], pairs[i + 1]));
        return list;
    }

    private static boolean hasHeader(HttpRequest request, String name) {
        for (HttpHeader h : request.headers()) {
            if (h.name().equalsIgnoreCase(name)) return true;
        }
        return false;
    }

    private static void testStripAndHighlight() {
        String color = "purple"; // -> magenta, as sent by the browser extension for purple
        AtomicReference<HighlightColor> reqHighlight = new AtomicReference<>();
        AtomicReference<HighlightColor> respHighlight = new AtomicReference<>();

        InterceptedRequest original = request(
                headers("Host", "example.com", "X-Kitsune-Color", color, "X-Kitsune-Extra", "1", "User-Agent", "test"),
                42,
                reqHighlight);

        ProxyRequestToBeSentAction sent = HARNESS.requestHandler.handleRequestToBeSent(original);
        HttpRequest cleaned = sent.request();
        check(!hasHeader(cleaned, "X-Kitsune-Color"), "X-Kitsune-Color must be stripped");
        check(!hasHeader(cleaned, "X-Kitsune-Extra"), "other X-Kitsune-* headers must be stripped");
        check(hasHeader(cleaned, "Host") && hasHeader(cleaned, "User-Agent"), "normal headers must be kept");
        eq(reqHighlight.get(), HighlightColor.MAGENTA, "request annotation set at request time");

        // Response's initiatingRequest still has the header in real Burp, but use the
        // stripped request here to exercise the pending-message-id fallback.
        InterceptedResponse response = response(cleaned, cleaned, 42, respHighlight);
        ProxyResponseReceivedAction received = HARNESS.responseHandler.handleResponseReceived(response);
        eq(received.annotations().highlightColor(), HighlightColor.MAGENTA, "response highlight from pending map");

        eq(HARNESS.requestHandler.handleRequestReceived(original).request(), original, "request received passes through");
    }

    private static void testInitiatingRequestFallback() {
        AtomicReference<HighlightColor> reqHighlight = new AtomicReference<>();
        AtomicReference<HighlightColor> respHighlight = new AtomicReference<>();

        InterceptedRequest original = request(
                headers("Host", "example.com", "X-Kitsune-Color", "red"), 7, reqHighlight);
        ProxyRequestToBeSentAction sent = HARNESS.requestHandler.handleRequestToBeSent(original);
        check(!hasHeader(sent.request(), "X-Kitsune-Color"), "header stripped for red request");

        // Simulate a response whose pending entry is missing: use a different message id.
        InterceptedResponse response = response(original, sent.request(), 999, respHighlight);
        ProxyResponseReceivedAction received = HARNESS.responseHandler.handleResponseReceived(response);
        eq(received.annotations().highlightColor(), HighlightColor.RED, "response highlight from initiatingRequest");
    }

    private static void testUnknownColorAndAliases() {
        AtomicReference<HighlightColor> reqHighlight = new AtomicReference<>();
        InterceptedRequest unknown = request(
                headers("Host", "example.com", "X-Kitsune-Color", "chartreuse"), 100, reqHighlight);
        ProxyRequestToBeSentAction sentUnknown = HARNESS.requestHandler.handleRequestToBeSent(unknown);
        check(!hasHeader(sentUnknown.request(), "X-Kitsune-Color"), "unknown color header still stripped");
        eq(reqHighlight.get(), null, "unknown color is not highlighted");

        AtomicReference<HighlightColor> hexHighlight = new AtomicReference<>();
        InterceptedRequest hex = request(
                headers("Host", "example.com", "X-Kitsune-Color", "#00ffff"), 101, hexHighlight);
        HARNESS.requestHandler.handleRequestToBeSent(hex);
        eq(hexHighlight.get(), HighlightColor.CYAN, "hex color maps to nearest Burp color");
    }

    private static void testOptions() throws Exception {
        setPrivateBoolean(HARNESS.extension, "stripHeaders", false);
        AtomicReference<HighlightColor> reqHighlight = new AtomicReference<>();
        InterceptedRequest keep = request(
                headers("Host", "example.com", "X-Kitsune-Color", "green"), 200, reqHighlight);
        HttpRequest notStripped = HARNESS.requestHandler.handleRequestToBeSent(keep).request();
        check(hasHeader(notStripped, "X-Kitsune-Color"), "stripping disabled keeps the header");

        setPrivateBoolean(HARNESS.extension, "highlightEnabled", false);
        AtomicReference<HighlightColor> respHighlight = new AtomicReference<>();
        HARNESS.requestHandler.handleRequestToBeSent(keep);
        InterceptedResponse response = response(keep, keep, 200, respHighlight);
        ProxyResponseReceivedAction received = HARNESS.responseHandler.handleResponseReceived(response);
        eq(received.annotations().highlightColor(), null, "highlighting disabled leaves color unset");

        // Restore defaults for any other tests.
        setPrivateBoolean(HARNESS.extension, "stripHeaders", true);
        setPrivateBoolean(HARNESS.extension, "highlightEnabled", true);
    }

    public static void main(String[] args) throws Exception {
        installFactory();
        initialize();
        testStripAndHighlight();
        testInitiatingRequestFallback();
        testUnknownColorAndAliases();
        testOptions();
        System.out.println("KitsuneBurpTest: " + checks + " checks passed");
    }
}
