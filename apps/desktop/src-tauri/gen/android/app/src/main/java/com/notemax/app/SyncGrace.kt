package com.notemax.app

import android.app.Service
import android.content.Intent
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/**
 * Keeps the app's process out of Android's freezer for a short while after the
 * app leaves the screen. Android freezes a cached app within seconds, which
 * can stop the upload of the last edits halfway (runtime.ts sends them the
 * moment the page is hidden). A running service makes the process count as
 * busy, so that upload finishes. It does nothing itself and ends on a timer.
 */
class SyncGrace : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private val stop = Runnable { stopSelf() }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    handler.removeCallbacks(stop)
    handler.postDelayed(stop, GRACE_MS)
    // Once it ends, Android has no reason to bring it back.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(stop)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object {
    /** Long enough for a slow phone network to send a few pages. */
    const val GRACE_MS = 30_000L
  }
}
