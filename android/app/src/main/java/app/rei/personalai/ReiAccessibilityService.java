package app.rei.personalai;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityEvent;

public class ReiAccessibilityService extends AccessibilityService {
    private static volatile ReiAccessibilityService instance;

    @Override public void onServiceConnected() { super.onServiceConnected(); instance = this; }
    @Override public void onAccessibilityEvent(AccessibilityEvent event) { /* No background collection. */ }
    @Override public void onInterrupt() { }
    @Override public void onDestroy() { if (instance == this) instance = null; super.onDestroy(); }

    static boolean isConnected() { return instance != null; }

    static String readVisibleText() {
        ReiAccessibilityService service = instance;
        if (service == null) return "";
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        if (root == null) return "";
        StringBuilder out = new StringBuilder();
        appendText(root, out, 0);
        root.recycle();
        return out.toString();
    }

    private static void appendText(AccessibilityNodeInfo node, StringBuilder out, int depth) {
        if (node == null || depth > 30 || out.length() > 12000) return;
        CharSequence text = node.getText();
        CharSequence desc = node.getContentDescription();
        if (text != null && text.length() > 0) out.append(text).append('\n');
        else if (desc != null && desc.length() > 0) out.append(desc).append('\n');
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) { appendText(child, out, depth + 1); child.recycle(); }
        }
    }

    static boolean clickVisibleText(String wanted) {
        ReiAccessibilityService service = instance;
        if (service == null || wanted == null || wanted.trim().isEmpty()) return false;
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        if (root == null) return false;
        boolean result = clickNode(root, wanted.trim());
        root.recycle();
        return result;
    }

    private static boolean clickNode(AccessibilityNodeInfo node, String wanted) {
        CharSequence text = node.getText();
        CharSequence desc = node.getContentDescription();
        if ((text != null && wanted.equalsIgnoreCase(text.toString().trim())) ||
            (desc != null && wanted.equalsIgnoreCase(desc.toString().trim()))) {
            if (node.isClickable()) return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            AccessibilityNodeInfo parent = node.getParent();
            if (parent != null) {
                boolean clicked = parent.isClickable() && parent.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                parent.recycle();
                if (clicked) return true;
            }
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                boolean clicked = clickNode(child, wanted);
                child.recycle();
                if (clicked) return true;
            }
        }
        return false;
    }

    static boolean performBack() {
        ReiAccessibilityService service = instance;
        return service != null && service.performGlobalAction(GLOBAL_ACTION_BACK);
    }
}
