package com.notemax.app

import android.app.Activity
import android.graphics.Color
import android.util.Log
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/**
 * Keeps the app clear of the status bar, the notch and the gesture bar, as
 * Readmax does. Android 15+ draws apps edge to edge, and WebViews older than
 * 140 report wrong env(safe-area-inset-*) values, so the insets are applied
 * here as padding instead of in CSS. The insets are consumed, so the page sees
 * env(safe-area-inset-*) as 0 and its own allowances for the bars do nothing.
 */
object SystemBars {
  fun keepClear(content: View) {
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
      view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
      WindowInsetsCompat.CONSUMED
    }
  }

  /**
   * The padded strips show the content view's background. The page calls
   * window.NotemaxBars.paint(color) with its --bg (apps/app/src/ui/appearance.ts),
   * so the strips follow the theme picked in Notemax, not only the system's.
   */
  fun listen(activity: Activity, webView: WebView) {
    webView.addJavascriptInterface(Bridge(activity), "NotemaxBars")
  }

  private class Bridge(private val activity: Activity) {
    @JavascriptInterface
    fun paint(color: String) {
      val parsed = try {
        Color.parseColor(color)
      } catch (err: IllegalArgumentException) {
        Log.w("notemax", "system bars: not a color: $color", err)
        return
      }
      val light = ColorUtils.calculateLuminance(parsed) > 0.5
      activity.runOnUiThread {
        activity.findViewById<View>(android.R.id.content).setBackgroundColor(parsed)
        WindowCompat.getInsetsController(activity.window, activity.window.decorView).apply {
          isAppearanceLightStatusBars = light
          isAppearanceLightNavigationBars = light
        }
      }
    }
  }
}
