package com.songtechnologies.sabitou

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import com.songtechnologies.sabitou.domain.*
import java.time.LocalDate
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

class SignupViewModel : ViewModel() {
    var data by mutableStateOf(Signup())
    var step by mutableStateOf(Step.NAME)
}

@Composable
fun OnboardingScreen(app: AppViewModel, vm: SignupViewModel = viewModel()) {
    val boot = app.boot ?: return
    val domains = boot.domains
    val extras = boot.courses.filter { it.isAdditional }
    val d = vm.data
    val step = vm.step
    var available by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(d.username) {
        available = null
        if (d.isValid(Step.USERNAME, LocalDate.now())) {
            delay(400)
            try { available = app.api.usernameAvailable(d.username).available }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { available = null }
        }
    }
    BackHandler(step.ordinal > 0) { vm.step = Step.entries[step.ordinal - 1] }
    Screen {
        val progress by animateFloatAsState((step.ordinal + 1f) / Step.entries.size, label = "progress")
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (step.ordinal > 0) IconButton({ vm.step = Step.entries[step.ordinal - 1] }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.cancel)) }
            LinearProgressIndicator(progress = { progress }, modifier = Modifier.weight(1f).height(8.dp))
            Text("${step.ordinal + 1}/${Step.entries.size}", Modifier.padding(start = 12.dp))
        }
        AnimatedContent(step, transitionSpec = { (slideInHorizontally { it / 4 } + fadeIn()) togetherWith fadeOut() }, label = "step") { s ->
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val icons = listOf(Icons.Filled.Person, Icons.Filled.AlternateEmail, Icons.Filled.Wc, Icons.Filled.Cake, Icons.Filled.Phone, Icons.Filled.Public, Icons.Filled.School, Icons.AutoMirrored.Filled.MenuBook, Icons.Filled.VerifiedUser)
        Box(Modifier.size(88.dp).clip(CircleShape).background(MaterialTheme.colorScheme.secondaryContainer), Alignment.Center) {
            Icon(icons[s.ordinal], null, Modifier.size(44.dp), MaterialTheme.colorScheme.primary)
        }
        Title(stringArrayResource(R.array.steps)[s.ordinal])
        when (s) {
            Step.NAME -> Field(d.name) { vm.data = d.copy(name = it) }
            Step.USERNAME -> {
                Field(d.username) { vm.data = d.copy(username = it) }
                available?.let { Text(stringResource(if (it) R.string.available else R.string.taken)) }
            }
            Step.SEX -> Sex.entries.forEach { sex ->
                Choice(stringResource(if (sex == Sex.FEMALE) R.string.female else R.string.male), d.sex == sex) { vm.data = d.copy(sex = sex) }
            }
            Step.BIRTH -> {
                Text(stringResource(R.string.birth_hint))
                Field(d.birth) { vm.data = d.copy(birth = it) }
                d.birthDate()?.let { if (ageOn(it, LocalDate.now()) in Rules.MIN_AGE..17) Text(stringResource(R.string.parental)) }
            }
            Step.PHONE -> Field(d.phone, KeyboardType.Phone) { vm.data = d.copy(phone = it) }
            Step.COUNTRY -> CountryPicker(d.country) { vm.data = d.copy(country = it) }
            Step.DOMAIN -> {
                Text(stringResource(R.string.domain_warning))
                domains.forEach { x -> Choice(x.name.get(language), d.domain == x.code) { vm.data = d.copy(domain = x.code) } }
            }
            Step.COURSES -> extras.forEach { x ->
                Choice(x.name.get(language), x.code in d.courses) { vm.data = d.toggleCourse(x.code) }
            }
            Step.CONSENT -> {
                Choice(stringResource(R.string.terms), d.terms) { vm.data = d.copy(terms = !d.terms) }
                Choice(stringResource(R.string.privacy), d.privacy) { vm.data = d.copy(privacy = !d.privacy) }
                if (d.isMinor(LocalDate.now())) Choice(stringResource(R.string.parental), d.parental) { vm.data = d.copy(parental = !d.parental) }
            }
        }
        }
        }
        app.error?.let { Text(stringResource(R.string.error, it)) }
        Button(
            onClick = { if (step == Step.CONSENT) { app.signUp(d) } else { vm.step = Step.entries[step.ordinal + 1] } },
            enabled = !app.busy && d.isValid(step, LocalDate.now()) && (step != Step.USERNAME || available == true),
            modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp),
            shape = RoundedCornerShape(16.dp),
        ) { Text(stringResource(R.string.next)) }
    }
}

@Composable
private fun Field(value: String, type: KeyboardType = KeyboardType.Text, onChange: (String) -> Unit) =
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth(), singleLine = true, shape = RoundedCornerShape(16.dp), keyboardOptions = KeyboardOptions(keyboardType = type))

@Composable
private fun Choice(label: String, selected: Boolean, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Surface(Modifier.fillMaxWidth().toggleable(value = selected, onValueChange = { onClick() }), RoundedCornerShape(16.dp),
        if (selected) colors.secondaryContainer else colors.surfaceContainer,
        border = if (selected) BorderStroke(2.dp, colors.primary) else null) {
        Row(Modifier.heightIn(min = 56.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f).padding(vertical = 8.dp))
            if (selected) Icon(Icons.Filled.CheckCircle, null, tint = colors.primary)
        }
    }
}

@Composable
private fun CountryPicker(code: String, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val locale = LocalConfiguration.current.locales[0]
    val countries = remember(locale) { Locale.getISOCountries().map { it to Locale("", it).getDisplayCountry(locale) }.sortedBy { it.second } }
    OutlinedButton({ open = true }, Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
        Text(countries.firstOrNull { it.first == code }?.second ?: stringResource(R.string.choose))
    }
    if (open) AlertDialog(
        onDismissRequest = { open = false },
        confirmButton = {},
        text = {
            LazyColumn {
                items(countries) { (iso, name) ->
                    Text(name, Modifier.fillMaxWidth().clickable { onPick(iso); open = false }.padding(vertical = 14.dp))
                }
            }
        },
    )
}
