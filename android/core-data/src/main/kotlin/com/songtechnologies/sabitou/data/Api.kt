package com.songtechnologies.sabitou.data

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import retrofit2.*
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import retrofit2.http.*

@Serializable data class Session(val accessToken: String, val refreshToken: String)
@Serializable data class GoogleBody(val idToken: String, val language: String)
@Serializable data class EmailBody(val email: String, val language: String)
@Serializable data class TokenBody(val token: String)
@Serializable data class RefreshBody(val refreshToken: String)
@Serializable data class Profile(val onboarded: Boolean, val missing: List<String>, val domainCode: String?, val courseCodes: List<String>, val username: String?, val stars: Int, val points: Int, val league: String, val avatarId: Int, val colorId: Int, val bio: String, val highestLevel: Int, val usernameChangeAllowedAt: String? = null, val email: String = "")
@Serializable data class MeBody(val name: String, val sex: String, val birthDate: String, val phone: String, val country: String, val language: String, val consents: Map<String, Boolean>)
@Serializable data class UsernameBody(val username: String)
@Serializable data class DomainBody(val domainCode: String, val confirm: Boolean? = null, val googleIdToken: String? = null, val emailToken: String? = null)
@Serializable data class Duels(val played: Int, val won: Int)
@Serializable data class CourseStat(val courseCode: String, val highestLevel: Int, val answered: Int, val correct: Int)
@Serializable data class Day(val date: String, val answered: Int)
@Serializable data class Stats(val starsToNextLeague: Int?, val duels: Duels, val courses: List<CourseStat>, val streakDays: Int, val timeSpentSec: Int, val week: List<Day>)
@Serializable data class CoursesBody(val courseCodes: List<String>)
@Serializable data class Name(val en: String, val fr: String) { fun get(language: String) = if (language == "fr") fr else en }
@Serializable data class Domain(val code: String, val name: Name)
@Serializable data class Course(val code: String, val domainCode: String?, val isAdditional: Boolean, val name: Name)
@Serializable data class Progress(val courseCode: String, val highestLevel: Int)
@Serializable data class Bootstrap(val app: AppInfo, val domains: List<Domain>, val courses: List<Course>, val progress: List<Progress>)
@Serializable data class Option(val id: String, val text: String)
@Serializable data class Question(val id: String, val text: String, val options: List<Option>, val timeLimitSec: Int)
@Serializable data class StartBody(val clientUuid: String, val courseCode: String, val level: Int, val language: String)
@Serializable data class Quiz(val sessionId: String, val total: Int, val questions: List<Question>, val serverNow: String)
@Serializable data class AnswerBody(val index: Int, val choiceId: String?, val shownAt: String)
@Serializable data class Graded(val correct: Boolean, val correctOptionId: String, val explanation: String, val score: Int, val upcoming: Question?)
@Serializable data class Result(val correct: Int, val total: Int, val passed: Boolean, val pointsAwarded: Int, val starsAwarded: Int)
@Serializable data class Entry(val rank: Int, val username: String, val stars: Int)
@Serializable data class Board(val entries: List<Entry>)

@Serializable data class Round(val id: String, val number: Int, val state: String, val stars: Int?)
@Serializable data class Week(val closesAt: String, val rounds: List<Round>, val stars: Int)
@Serializable data class RoundBody(val clientUuid: String, val language: String)
@Serializable data class UserCard(val id: String, val username: String, val league: String?)
@Serializable data class FriendRequest(val requestId: String, val user: UserCard)
@Serializable data class Friends(val friends: List<UserCard>, val incoming: List<FriendRequest>, val outgoing: List<FriendRequest>)
@Serializable data class Users(val users: List<UserCard>)
@Serializable data class UserBody(val userId: String)
@Serializable data class ReportBody(val userId: String, val reason: String)

@Serializable data class LookBody(val avatarId: Int, val colorId: Int, val bio: String)
@Serializable data class Available(val available: Boolean)

@Serializable data class AppInfo(val latestVersion: String, val minVersion: String)
@Serializable data class CourseBody(val courseCode: String)
@Serializable data class Queue(val status: String, val matchId: String?)
@Serializable data class Current(val index: Int, val opensAt: String, val closesAt: String, val answered: Boolean)
@Serializable data class Player(val username: String, val avatarId: Int, val colorId: Int, val isMe: Boolean, val answered: Int, val score: Int, val forfeited: Boolean)
@Serializable data class Outcome(val winnerUserId: String?, val starsAwarded: Int, val pointsAwarded: Int)
@Serializable data class Match(val id: String, val state: String, val serverNow: String, val total: Int, val current: Current?, val questions: List<Question>, val players: List<Player>, val result: Outcome?)
@Serializable data class MatchAnswer(val index: Int, val choiceId: String?, val language: String)
@Serializable data class MatchGraded(val index: Int, val correct: Boolean, val correctOptionId: String, val match: Match)
@Serializable data class Opponent(val username: String)
@Serializable data class Clash(val matchId: String, val incoming: Boolean, val myTurnStarted: Boolean, val opponent: Opponent)
@Serializable data class Clashes(val clashes: List<Clash>)
@Serializable data class ClashBody(val friendId: String, val courseCode: String)
@Serializable data class DeviceBody(val fcmToken: String, val platform: String)
@Serializable data class EventBody(val type: String, val sessionId: String)
@Serializable data class Device(val id: String, val deviceName: String?, val lastUsedAt: String, val current: Boolean)
@Serializable data class Devices(val sessions: List<Device>)

interface Api {
    @POST("v1/matchmaking") suspend fun queue(@Body body: CourseBody): Queue
    @DELETE("v1/matchmaking") suspend fun leaveQueue(): Response<Unit>
    @GET("v1/matches/{id}") suspend fun match(@Path("id") id: String, @Query("language") language: String): Match
    @POST("v1/matches/{id}/answers") suspend fun matchAnswer(@Path("id") id: String, @Body body: MatchAnswer): MatchGraded
    @GET("v1/clashes") suspend fun clashes(): Clashes
    @POST("v1/clashes") suspend fun challenge(@Body body: ClashBody): Match
    @POST("v1/clashes/{id}/accept") suspend fun accept(@Path("id") id: String, @Query("language") language: String): Match
    @POST("v1/me/devices") suspend fun device(@Body body: DeviceBody): Response<Unit>
    @POST("v1/integrity/events") suspend fun event(@Body body: EventBody): Response<Unit>
    @GET("v1/me/stats") suspend fun stats(): Stats
    @GET("v1/me/sessions") suspend fun sessions(): Devices
    @DELETE("v1/me/sessions/{id}") suspend fun endSession(@Path("id") id: String): Response<Unit>
    @GET("v1/me/username-available") suspend fun usernameAvailable(@Query("username") username: String): Available
    @PATCH("v1/me") suspend fun saveLook(@Body body: LookBody): Profile
    @DELETE("v1/me") suspend fun deleteAccount(): Response<Unit>
    @POST("v1/auth/logout") suspend fun logout(@Body body: RefreshBody): Response<Unit>
    @GET("v1/competition/week") suspend fun week(): Week
    @POST("v1/competition/rounds/{id}/start") suspend fun startRound(@Path("id") id: String, @Body body: RoundBody): Quiz
    @GET("v1/friends") suspend fun friends(): Friends
    @GET("v1/friends/recommendations") suspend fun suggestions(): Users
    @GET("v1/users/search") suspend fun search(@Query("q") q: String): Users
    @POST("v1/friends/requests") suspend fun request(@Body body: UserBody): Response<Unit>
    @POST("v1/friends/requests/{id}/accept") suspend fun acceptRequest(@Path("id") id: String): Response<Unit>
    @DELETE("v1/friends/requests/{id}") suspend fun decline(@Path("id") id: String): Response<Unit>
    @DELETE("v1/friends/{id}") suspend fun remove(@Path("id") id: String): Response<Unit>
    @POST("v1/blocks") suspend fun block(@Body body: UserBody): Response<Unit>
    @POST("v1/reports") suspend fun report(@Body body: ReportBody): Response<Unit>
    @POST("v1/auth/google") suspend fun google(@Body body: GoogleBody): Session
    @POST("v1/auth/email/request") suspend fun emailLink(@Body body: EmailBody): Response<Unit>
    @POST("v1/auth/email/verify") suspend fun verify(@Body body: TokenBody): Session
    @POST("v1/auth/refresh") suspend fun refresh(@Body body: RefreshBody): Session
    @GET("v1/bootstrap") suspend fun bootstrap(): Bootstrap
    @GET("v1/me") suspend fun me(): Profile
    @PATCH("v1/me") suspend fun saveMe(@Body body: MeBody): Profile
    @PATCH("v1/me/username") suspend fun saveUsername(@Body body: UsernameBody): Profile
    @PATCH("v1/me/domain") suspend fun saveDomain(@Body body: DomainBody): Profile
    @PATCH("v1/me/courses") suspend fun saveCourses(@Body body: CoursesBody): Profile
    @POST("v1/quiz/sessions") suspend fun start(@Body body: StartBody): Quiz
    @POST("v1/quiz/sessions/{id}/answers") suspend fun answer(@Path("id") id: String, @Body body: AnswerBody): Graded
    @POST("v1/quiz/sessions/{id}/complete") suspend fun complete(@Path("id") id: String): Result
    @POST("v1/quiz/sessions/{id}/cancel") suspend fun cancel(@Path("id") id: String): Response<Unit>
    @GET("v1/leaderboards") suspend fun leaderboard(@Query("scope") scope: String): Board
}

interface TokenStore { var session: Session?; val deviceId: String }

fun createApi(baseUrl: String, store: TokenStore): Api {
    val json = Json { ignoreUnknownKeys = true }
    fun build(client: OkHttpClient) = Retrofit.Builder().baseUrl(baseUrl).client(client)
        .addConverterFactory(json.asConverterFactory("application/json".toMediaType())).build().create(Api::class.java)
    val base = OkHttpClient.Builder().addInterceptor { chain ->
        chain.proceed(chain.request().newBuilder().header("x-device-id", store.deviceId).build())
    }.build()
    val plain = build(base)
    val lock = Any()
    val authed = base.newBuilder()
        .addInterceptor { chain ->
            val request = chain.request().newBuilder()
            store.session?.let { request.header("Authorization", "Bearer ${it.accessToken}") }
            chain.proceed(request.build())
        }
        .authenticator { _, response ->
            if (response.priorResponse != null || "/auth/" in response.request.url.encodedPath) null
            else synchronized(lock) {
                // Only one refresh at a time: reusing a refresh token signs the device out.
                var current = store.session
                if (current != null && response.request.header("Authorization") == "Bearer ${current.accessToken}") {
                    current = try {
                        runBlocking { plain.refresh(RefreshBody(current!!.refreshToken)) }.also { store.session = it }
                    } catch (e: HttpException) {
                        if (e.code() == 401) store.session = null
                        null
                    } catch (e: java.io.IOException) { null }
                }
                current?.let { response.request.newBuilder().header("Authorization", "Bearer ${it.accessToken}").build() }
            }
        }.build()
    return build(authed)
}
