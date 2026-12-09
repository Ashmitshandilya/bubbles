package `in`.heybubbles.app.ui.components

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

/** Always reachable, even on the lock screen. Opens the dialler; it never places a call by itself. */
@Composable
fun CrisisHelp(modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    fun dial(number: String) = ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$number")))
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Get help now", style = MaterialTheme.typography.titleLarge)
        Text(
            "If you ever feel you might harm yourself, please reach out right away: in India call 112, or Tele-MANAS on 14416 (free, 24x7). Elsewhere, call your local emergency number.",
            style = MaterialTheme.typography.bodyMedium,
        )
        OutlinedButton(onClick = { dial("112") }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Call 112") }
        OutlinedButton(onClick = { dial("14416") }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Call Tele-MANAS 14416") }
    }
}
