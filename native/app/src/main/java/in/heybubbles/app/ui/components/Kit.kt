package `in`.heybubbles.app.ui.components

import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.style.TextGeometricTransform
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.semantics.heading
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.Space
import `in`.heybubbles.app.ui.theme.look

/**
 * The app's ground, as on the website. By day it is soft and glowy: pink and lilac washes and two still soap bubbles at the edges. At
 * night there is a wash top left and on the right, with faint lines across. Nothing here moves.
 */
@Composable
fun BubblesBackground(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    val look = look
    Box(
        // Built once per screen size and theme, so scrolling and typing never rebuild it.
        modifier.fillMaxSize().background(look.bg).drawWithCache {
            val right = Offset(size.width, 240.dp.toPx())
            val first = Brush.radialGradient(listOf(look.accent.copy(alpha = if (look.dark) 0.15f else 0.13f), Color.Transparent), Offset.Zero, size.width)
            val second = Brush.radialGradient(listOf(look.blue.copy(alpha = if (look.dark) 0.14f else 0.12f), Color.Transparent), right, size.width * 1.1f)
            val low = Offset(0f, size.height)
            val third = Brush.radialGradient(listOf(look.blue.copy(alpha = 0.09f), Color.Transparent), low, size.width)
            // Centre and radius of each day bubble, with the small highlight that makes it read as a soap bubble.
            val bubbles = if (look.dark) emptyList() else listOf(
                SoapBubble(Offset(size.width + 14.dp.toPx(), 150.dp.toPx()), 78.dp.toPx(), Offset(size.width - 16.dp.toPx(), 118.dp.toPx()), 11.dp.toPx()),
                SoapBubble(Offset(42.dp.toPx(), 614.dp.toPx()), 46.dp.toPx(), Offset(26.dp.toPx(), 596.dp.toPx()), 7.dp.toPx()),
            )
            val films = bubbles.map {
                Brush.radialGradient(
                    0.72f to Color.Transparent, 0.89f to look.pinkGlow.copy(alpha = 0.24f), 0.95f to look.blue.copy(alpha = 0.28f),
                    0.97f to look.of(Hue.Sky).copy(alpha = 0.22f), 1f to Color.Transparent, center = it.centre, radius = it.radius,
                )
            }
            val step = 3.dp.toPx()
            val lines = if (look.dark) List((size.height / step).toInt()) { Offset(0f, it * step) } else emptyList()
            val line = Size(size.width, 1.dp.toPx())
            onDrawBehind {
                drawCircle(first, size.width, Offset.Zero)
                drawCircle(second, size.width * 1.1f, right)
                if (!look.dark) drawCircle(third, size.width, low)
                bubbles.forEachIndexed { i, bubble ->
                    drawCircle(films[i], bubble.radius, bubble.centre)
                    drawCircle(Color.White, bubble.shineRadius * 0.6f, bubble.shine, alpha = 0.9f)
                }
                lines.forEach { drawRect(look.accent, it, line, alpha = 0.03f) }
            }
        },
        content = content,
    )
}

private class SoapBubble(val centre: Offset, val radius: Float, val shine: Offset, val shineRadius: Float)

/** The heading style of a page: the display face, with a neon glow at night. One per screen. */
@Composable
fun pageTitleStyle(): TextStyle {
    val look = look
    val base = MaterialTheme.typography.headlineLarge.copy(color = look.title)
    return if (look.dark) base.copy(shadow = Shadow(look.accent.copy(alpha = 0.45f), Offset.Zero, 32f)) else base
}

/** The top of a screen: a small label with a lit dot over the page's title. */
@Composable
fun ScreenTitle(eyebrow: String, title: String, modifier: Modifier = Modifier, attitude: Boolean = false) {
    // Night's attitude (docs/bubbles-4/night.md) is opt-in per screen: heavy, slanted, squeezed capitals over a short slash.
    // Anything sensitive leaves it off and reads the same as by day.
    val loud = attitude && look.dark
    val accent = look.accent
    Column(modifier.fillMaxWidth().padding(horizontal = Space.xl, vertical = Space.lg), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PageLabel(eyebrow)
        val base = pageTitleStyle()
        Text(
            if (loud) title.uppercase() else title,
            Modifier.semantics { heading(); contentDescription = title },
            style = if (loud) base.copy(fontWeight = FontWeight.Black, fontStyle = FontStyle.Italic, textGeometricTransform = TextGeometricTransform(scaleX = 0.86f)) else base,
        )
        if (loud) Box(Modifier.width(56.dp).height(3.dp).graphicsLayer { rotationZ = -8f }.background(accent))
    }
}

/** The way back from a page opened on top of another. */
@Composable
fun BackLink(onBack: () -> Unit) {
    TextButton(
        onBack, Modifier.padding(start = 12.dp, top = 8.dp).heightIn(min = 48.dp).semantics { contentDescription = "Back" },
        colors = ButtonDefaults.textButtonColors(contentColor = look.muted),
    ) { Text("← Back", style = MaterialTheme.typography.labelLarge) }
}

/** The label above a page title, with its lit dot. */
@Composable
fun PageLabel(text: String, modifier: Modifier = Modifier) {
    val look = look
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Dot(look.accent, 8.dp, if (look.dark) Modifier.shadow(8.dp, CircleShape, ambientColor = look.accent, spotColor = look.accent) else Modifier)
        Eyebrow(text)
    }
}

/** What a part of a page is called, in the display face. */
@Composable
fun Heading(text: String, modifier: Modifier = Modifier) {
    Text(text, modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
}

/** A small uppercase label over a single value. */
@Composable
fun Eyebrow(text: String, modifier: Modifier = Modifier, color: Color = look.muted) {
    Text(text.uppercase(), modifier, style = MaterialTheme.typography.labelMedium, color = color, letterSpacing = 0.14.em)
}

@Composable
fun Dot(color: Color, size: Dp = 10.dp, modifier: Modifier = Modifier) {
    Box(modifier.size(size).background(color, CircleShape))
}

/** The thin line that opens a section: accent fading through blue and pink to nothing. */
@Composable
fun Rule(modifier: Modifier = Modifier) {
    val look = look
    Box(
        modifier.fillMaxWidth().height(1.dp).background(
            Brush.horizontalGradient(0f to look.accent.copy(alpha = 0.6f), 0.55f to look.blue.copy(alpha = 0.5f), 0.88f to look.pinkGlow.copy(alpha = 0.45f), 1f to Color.Transparent),
        ),
    )
}

/** A part of a page with no box: the gradient line, then the content. */
@Composable
fun Section(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(Space.md)) {
        Rule()
        content()
    }
}

/** A box, only for things that really are separate from each other: a post, a meal, a form. [selected] outlines it in the accent. */
@Composable
fun BubbleCard(modifier: Modifier = Modifier, selected: Boolean = false, onClick: (() -> Unit)? = null, content: @Composable () -> Unit) {
    val look = look
    val shape = MaterialTheme.shapes.large
    val border = BorderStroke(1.dp, if (selected) look.accent else look.line)
    // A soft pink glow under the card by day; flat at night.
    val lift = if (look.dark) modifier else modifier.shadow(10.dp, shape, ambientColor = look.accent.copy(alpha = 0.3f), spotColor = look.accent.copy(alpha = 0.3f))
    if (onClick != null) Surface(onClick = onClick, modifier = lift, shape = shape, color = look.surface, border = border) { content() }
    else Surface(modifier = lift, shape = shape, color = look.surface, border = border) { content() }
}

/** A note that asks to be noticed: a raised box with a coloured bar down its left edge. [urgent] adds a red wash. */
@Composable
fun Callout(bar: Color, modifier: Modifier = Modifier, urgent: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val look = look
    val fill = if (urgent) look.wash(look.urgent).compositeOver(look.raised) else look.raised
    Surface(modifier.fillMaxWidth(), shape = MaterialTheme.shapes.medium, color = fill, contentColor = look.ink, border = BorderStroke(1.dp, look.lineStrong)) {
        Column(
            Modifier.drawBehind { drawRect(bar, size = Size(6.dp.toPx(), size.height)) }.padding(start = 20.dp, end = 16.dp, top = 14.dp, bottom = 14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            content = content,
        )
    }
}

enum class ButtonKind { Primary, Secondary, Quiet, Danger }

/** Every button that is not a plain text link: a pill at least 48dp tall. One primary per part of a screen. */
@Composable
fun PillButton(text: String, modifier: Modifier = Modifier, kind: ButtonKind = ButtonKind.Primary, enabled: Boolean = true, dot: Color? = null, onClick: () -> Unit) {
    val look = look
    val sized = modifier.heightIn(min = 48.dp)
    val label: @Composable () -> Unit = {
        if (dot != null) Dot(dot, 8.dp, Modifier.padding(end = 8.dp))
        Text(text, style = MaterialTheme.typography.labelLarge)
    }
    when (kind) {
        ButtonKind.Primary -> {
            val glow = if (enabled) Modifier.shadow(14.dp, CircleShape, ambientColor = look.accent, spotColor = look.accent) else Modifier
            Button(onClick, sized.then(glow), enabled) { label() }
        }
        ButtonKind.Danger -> Button(onClick, sized, enabled, colors = ButtonDefaults.buttonColors(containerColor = look.urgentFill, contentColor = Color.White)) { label() }
        ButtonKind.Secondary -> OutlinedButton(onClick, sized, enabled, border = BorderStroke(1.dp, look.lineStrong), colors = ButtonDefaults.outlinedButtonColors(contentColor = look.ink)) { label() }
        ButtonKind.Quiet -> TextButton(onClick, sized, enabled) { label() }
    }
}

/** A choice that can be on or off: an outline that lights up in the accent when chosen. */
@Composable
fun Chip(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val look = look
    FilterChip(
        selected, onClick, label = { Text(text) }, modifier = modifier.heightIn(min = 48.dp), shape = CircleShape,
        colors = FilterChipDefaults.filterChipColors(labelColor = look.ink),
        border = FilterChipDefaults.filterChipBorder(enabled = true, selected = selected, borderColor = look.lineStrong, selectedBorderColor = look.accent, selectedBorderWidth = 1.dp),
    )
}

/** A short label with its colour, for something that cannot be tapped. */
@Composable
fun Tag(text: String, color: Color, modifier: Modifier = Modifier) {
    Text(text, modifier.background(look.wash(color), CircleShape).padding(horizontal = 12.dp, vertical = 6.dp), style = MaterialTheme.typography.labelMedium, color = color)
}

/** One thing in a list that opens: a coloured dot if it has a family, its name, a line about it, a chevron and a hairline under. */
@Composable
fun ListRow(title: String, modifier: Modifier = Modifier, subtitle: String? = null, dot: Color? = null, selected: Boolean = false, onClick: () -> Unit) {
    val look = look
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 56.dp).padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (dot != null) Dot(dot)
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium, color = if (selected) look.accent else look.ink)
                if (subtitle != null) Text(subtitle, style = MaterialTheme.typography.bodySmall, color = look.muted)
            }
            Text("›", style = MaterialTheme.typography.headlineSmall, color = look.muted)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(look.line))
    }
}

/** Something not known yet, shown as an open dashed ring so it never reads as fine. */
@Composable
fun GapNote(text: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        GapRing()
        Text(text, style = MaterialTheme.typography.bodyMedium, color = look.muted)
    }
}

@Composable
fun GapRing(modifier: Modifier = Modifier, size: Dp = 20.dp) {
    val colour = look.gap
    Box(
        modifier.size(size).drawBehind {
            drawCircle(colour, style = Stroke(2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))))
        },
    )
}

/** A placeholder block that breathes while content loads: calmer than a spinner, and it keeps the layout from jumping. */
@Composable
fun Skeleton(modifier: Modifier = Modifier, shape: Shape = MaterialTheme.shapes.large) {
    val t = rememberInfiniteTransition(label = "skeleton")
    val a by t.animateFloat(0.35f, 0.9f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "alpha")
    Box(modifier.background(look.raised.copy(alpha = a), shape))
}

/** A paragraph. */
@Composable
fun Body(text: String) = Text(text, style = MaterialTheme.typography.bodyLarge)

/** A quiet aside. */
@Composable
fun Small(text: String) = Text(text, style = MaterialTheme.typography.bodySmall, color = look.muted)

/** Why something did not work, when there is a reason to say. */
@Composable
fun Problem(text: String?) {
    if (text != null) Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
}
