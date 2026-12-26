package `in`.heybubbles.app.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import `in`.heybubbles.app.R

@OptIn(ExperimentalTextApi::class)
private fun family(res: Int, vararg weights: FontWeight) = FontFamily(
    weights.map { w -> Font(res, w, variationSettings = FontVariation.Settings(FontVariation.weight(w.weight))) }
)

// The website's two faces (both SIL Open Font License): Anybody for headings, Figtree for everything read.
private val Anybody = family(R.font.anybody, FontWeight.Bold)
private val Figtree = family(R.font.figtree, FontWeight.Normal, FontWeight.Medium, FontWeight.SemiBold, FontWeight.Bold)

private fun heading(size: Int, line: Int) =
    TextStyle(fontFamily = Anybody, fontWeight = FontWeight.Bold, fontSize = size.sp, lineHeight = line.sp, letterSpacing = (-0.02).em)
private fun body(size: Int, weight: FontWeight, line: Int) =
    TextStyle(fontFamily = Figtree, fontWeight = weight, fontSize = size.sp, lineHeight = line.sp)

val BubblesTypography = Typography(
    displayLarge = heading(48, 52),
    displayMedium = heading(40, 44),
    displaySmall = heading(34, 40),
    headlineLarge = heading(32, 36),
    headlineMedium = heading(28, 32),
    headlineSmall = heading(23, 28),
    titleLarge = heading(20, 26),
    titleMedium = body(17, FontWeight.SemiBold, 24),
    titleSmall = body(15, FontWeight.SemiBold, 20),
    bodyLarge = body(16, FontWeight.Normal, 24),
    bodyMedium = body(14, FontWeight.Normal, 21),
    bodySmall = body(12, FontWeight.Normal, 17),
    labelLarge = body(15, FontWeight.SemiBold, 20),
    labelMedium = body(13, FontWeight.SemiBold, 18),
    labelSmall = body(11, FontWeight.SemiBold, 16),
)
