package com.songtechnologies.sabitou
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.res.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.*
import com.songtechnologies.sabitou.data.*
import com.songtechnologies.sabitou.domain.*
import kotlinx.coroutines.*
import java.util.Locale

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color

private val avatars = listOf(R.drawable.avatar_1, R.drawable.avatar_2, R.drawable.avatar_3, R.drawable.avatar_4, R.drawable.avatar_5, R.drawable.avatar_6)
private val backgrounds = listOf(Color(0xFFF6E9D8), Color(0xFFF4B942), Color(0xFF8FC9B9), Color(0xFF9DB9E8), Color(0xFFE99A7C), Color(0xFFB9A3D0))

@Composable
fun Avatar(avatarId: Int, colorId: Int, description: String, modifier: Modifier = Modifier) = Image(
    painterResource(avatars[(avatarId - 1).mod(avatars.size)]), description,
    modifier.clip(CircleShape).background(backgrounds[(colorId - 1).mod(backgrounds.size)]),
)

@Composable
fun ProfileScreen(app: AppViewModel) = Screen {
    val p = app.profile ?: return@Screen
    var avatar by remember { mutableStateOf(p.avatarId.coerceIn(1, 6)) }
    var color by remember { mutableStateOf(p.colorId.coerceIn(1, 6)) }
    var bio by remember { mutableStateOf(p.bio) }
    Avatar(avatar, color, p.username.orEmpty(), Modifier.size(128.dp).align(Alignment.CenterHorizontally))
    Title(p.username.orEmpty())
    Text("${p.league} · ${p.points} pts · ${p.stars} ★ · " + stringResource(R.string.level, p.highestLevel))
    val label = stringResource(R.string.choose_avatar)
    (1..6).chunked(3).forEach { row ->
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
            row.forEach { id -> Avatar(id, color, "$label $id", Modifier.size(if (id == avatar) 80.dp else 64.dp).clickable { avatar = id }) }
        }
    }
    val colorLabel = stringResource(R.string.choose_color)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        backgrounds.forEachIndexed { i, c ->
            Box(Modifier.size(48.dp).clip(CircleShape).background(c).clickable(onClickLabel = "$colorLabel ${i + 1}") { color = i + 1 }) {
                if (color == i + 1) Text("✓", Modifier.align(Alignment.Center), color = Color(0xFF2A1B15))
            }
        }
    }
    OutlinedTextField(bio, { bio = it.take(Rules.MAX_BIO_LENGTH) }, Modifier.fillMaxWidth(), label = { Text("Bio") })
    app.error?.let { Text(stringResource(R.string.error, it)) }
    BigButton(stringResource(R.string.save)) { app.saveLook(LookBody(avatar, color, bio.trim())) }
}

