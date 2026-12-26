package `in`.heybubbles.app.ui

import androidx.compose.material.icons.materialIcon
import androidx.compose.material.icons.materialPath
import androidx.compose.ui.graphics.vector.ImageVector

/** A round chat bubble with a small tail: the Tell button. Drawn here so the app needs no extended icon set. */
val ChatBubbleIcon: ImageVector = materialIcon(name = "ChatBubble") {
    materialPath {
        moveTo(12f, 3f)
        curveTo(6.9f, 3f, 3f, 6.6f, 3f, 11f)
        curveTo(3f, 13.3f, 4.1f, 15.4f, 5.9f, 16.8f)
        lineTo(5f, 20.5f)
        lineTo(9.1f, 18.7f)
        curveTo(10f, 18.9f, 11f, 19f, 12f, 19f)
        curveTo(17.1f, 19f, 21f, 15.4f, 21f, 11f)
        curveTo(21f, 6.6f, 17.1f, 3f, 12f, 3f)
        close()
    }
}

/** Three rising bars: the Days tab. */
val DaysIcon: ImageVector = materialIcon(name = "Days") {
    materialPath {
        moveTo(5f, 13f); lineTo(8.5f, 13f); lineTo(8.5f, 20f); lineTo(5f, 20f); close()
        moveTo(10.25f, 8f); lineTo(13.75f, 8f); lineTo(13.75f, 20f); lineTo(10.25f, 20f); close()
        moveTo(15.5f, 4f); lineTo(19f, 4f); lineTo(19f, 20f); lineTo(15.5f, 20f); close()
    }
}

/** Four rounded tiles: the Spaces tab. */
val SpacesIcon: ImageVector = materialIcon(name = "Spaces") {
    materialPath {
        for ((x, y) in listOf(4f to 4f, 13f to 4f, 4f to 13f, 13f to 13f)) {
            moveTo(x + 2f, y); lineTo(x + 5f, y); curveTo(x + 6.1f, y, x + 7f, y + 0.9f, x + 7f, y + 2f)
            lineTo(x + 7f, y + 5f); curveTo(x + 7f, y + 6.1f, x + 6.1f, y + 7f, x + 5f, y + 7f)
            lineTo(x + 2f, y + 7f); curveTo(x + 0.9f, y + 7f, x, y + 6.1f, x, y + 5f)
            lineTo(x, y + 2f); curveTo(x, y + 0.9f, x + 0.9f, y, x + 2f, y); close()
        }
    }
}
