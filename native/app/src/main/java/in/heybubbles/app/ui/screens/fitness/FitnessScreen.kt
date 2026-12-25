package `in`.heybubbles.app.ui.screens.fitness

import `in`.heybubbles.app.ui.components.Rule
import `in`.heybubbles.app.ui.components.ListRow
import `in`.heybubbles.app.ui.theme.Hue
import `in`.heybubbles.app.ui.theme.look
import `in`.heybubbles.app.ui.components.Section
import `in`.heybubbles.app.ui.components.PillButton
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.JsonObject
import `in`.heybubbles.app.data.Api
import `in`.heybubbles.app.data.bool
import `in`.heybubbles.app.data.fmtNum
import `in`.heybubbles.app.data.num
import `in`.heybubbles.app.data.obj
import `in`.heybubbles.app.data.str
import `in`.heybubbles.app.ui.theme.Bubbles

/** Fitness inside the app: a hub and its pages. Every number comes from the server; every safety rule is the server's. */
@Composable
fun FitnessScreen(api: Api, onBack: () -> Unit) {
    var page by rememberSaveable { mutableStateOf("hub") }
    when (page) {
        "setup" -> BodySetupScreen(api, onBack = { page = "hub" })
        "food" -> FoodLogScreen(api, onBack = { page = "hub" })
        "diet" -> DietScreen(api, onBack = { page = "hub" })
        "workouts" -> WorkoutsScreen(api, onBack = { page = "hub" })
        "progress" -> ProgressScreen(api, onBack = { page = "hub" })
        "transform" -> TransformScreen(api, onBack = { page = "hub" }, open = { page = it })
        else -> FitnessHub(api, onBack = onBack, open = { page = it })
    }
}

@Composable
private fun FitnessHub(api: Api, onBack: () -> Unit, open: (String) -> Unit) {
    val loader = rememberLoad(api, "/fitness/summary")
    FitnessPage("Your day, gently", onBack = onBack) {
        Text("Everything here is an estimate that moves with you. Close is good enough.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        LoadGate(loader) { s ->
            val targets = s.obj("targets")
            if (targets == null) {
                Section {
                    Text("Let's set up your numbers", style = MaterialTheme.typography.titleLarge)
                    Text(s.str("message") ?: "Add a few details so Bubbles can work out calories, protein and water for you.", style = MaterialTheme.typography.bodyMedium)
                    PillButton("Add my details") { open("setup") }
                }
            } else TodayCard(s, targets) { open("food") }

            Column {
                Rule()
                Tool("Calorie calculator", "Say what you ate in your own words. Bubbles turns it into an estimate you confirm.", if ((s.num("entries") ?: 0.0) > 0) "Logged today" else "Not logged") { open("food") }
                Tool("Diet planner", "A week of meals that fit your food, allergies and numbers, with swaps and a grocery list.", if (s.bool("has_diet_plan") == true) "Plan ready" else "Not started") { open("diet") }
                Tool("Workouts", "A gentle weekly plan that adapts to your energy, sleep and any sore spots.", if (s.bool("has_workout_plan") == true) "Plan ready" else "Not started") { open("workouts") }
                Tool("Strict transformation", "A structured, safety-checked plan toward a target weight. Careful screening first.", s.obj("transform")?.str("status")?.replaceFirstChar { it.uppercase() } ?: "Not started") { open("transform") }
                Tool("Progress", "Weight trend and measurements.", "") { open("progress") }
                Tool("Your details", "Height, weight, food style, equipment and life stage.", if (targets == null) "Needed" else "") { open("setup") }
            }
            ClinicalNote(s.obj("review"))
            Disclaimer()
        }
    }
}

@Composable
private fun Tool(title: String, text: String, status: String, onClick: () -> Unit) =
    ListRow(title, subtitle = if (status.isEmpty()) text else "$status. $text", onClick = onClick)

@Composable
private fun TodayCard(s: JsonObject, t: JsonObject, onLog: () -> Unit) {
    val budget = s.obj("budget")
    val eaten = budget?.num("eaten_kcal") ?: 0.0
    val goal = budget?.num("budget_kcal") ?: t.num("kcal") ?: 0.0
    val logged = s.bool("intake_logged") != false
    val fraction = if (goal > 0) (eaten / goal).toFloat().coerceIn(0f, 1f) else 0f
    val ringColor = look.of(Hue.Mint)
    val track = look.raised
    Section {
        Text("Today (estimate)", style = MaterialTheme.typography.titleSmall)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Box(Modifier.size(110.dp).semantics { contentDescription = if (logged) "${fmtNum(eaten)} of about ${fmtNum(goal)} kilocalories eaten today, estimate" else "Nothing logged today yet" }, contentAlignment = Alignment.Center) {
                Canvas(Modifier.size(110.dp)) {
                    val stroke = Stroke(width = 14.dp.toPx(), cap = StrokeCap.Round)
                    val inset = 7.dp.toPx()
                    val size = Size(this.size.width - inset * 2, this.size.height - inset * 2)
                    drawArc(track, 0f, 360f, false, Offset(inset, inset), size, style = stroke)
                    if (fraction > 0f) drawArc(ringColor, -90f, 360f * fraction, false, Offset(inset, inset), size, style = stroke)
                }
                Text(if (logged) fmtNum(eaten) else "–", style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
            }
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("of about ${fmtNum(goal)} kcal", style = MaterialTheme.typography.bodyLarge)
                budget?.num("remaining_kcal")?.let {
                    Text(if (!logged) "Nothing logged yet" else if (it >= 0) "About ${fmtNum(it)} kcal left" else "A little over, and that is fine", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                val water = t.num("water_ml")
                if (water != null) Text("Water goal about ${"%.1f".format(water / 1000.0)} L", style = MaterialTheme.typography.bodyMedium)
                t.num("steps")?.let { Text("Steps goal ${fmtNum(it)}", style = MaterialTheme.typography.bodyMedium) }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Macro("Protein", t.num("protein_g"), (s.obj("eaten")?.num("protein_g")))
            Macro("Carbs", t.num("carbs_g"), (s.obj("eaten")?.num("carbs_g")))
            Macro("Fat", t.num("fat_g"), (s.obj("eaten")?.num("fat_g")))
        }
        PillButton("Log a meal", onClick = onLog)
    }
}

@Composable
private fun Macro(name: String, target: Double?, eaten: Double?) {
    Column {
        Text(name, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("${fmtNum(eaten ?: 0.0)} / ${fmtNum(target)} g", style = MaterialTheme.typography.bodyMedium)
    }
}
