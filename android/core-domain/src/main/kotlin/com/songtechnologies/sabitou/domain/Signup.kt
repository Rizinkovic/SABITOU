package com.songtechnologies.sabitou.domain

import java.time.LocalDate

enum class Step { NAME, USERNAME, SEX, BIRTH, PHONE, COUNTRY, DOMAIN, COURSES, CONSENT }
enum class Sex { FEMALE, MALE }

data class Signup(
    val name: String = "", val username: String = "", val sex: Sex? = null, val birth: String = "",
    val phone: String = "", val country: String = "", val domain: String? = null,
    val courses: Set<String> = emptySet(), val terms: Boolean = false, val privacy: Boolean = false, val parental: Boolean = false,
) {
    fun birthDate(): LocalDate? = runCatching { LocalDate.parse(birth.trim()) }.getOrNull()

    fun isMinor(today: LocalDate) = birthDate()?.let { ageOn(it, today) < 18 } == true

    /** Client-side checks only. The server validates again. */
    fun isValid(step: Step, today: LocalDate): Boolean = when (step) {
        Step.NAME -> name.trim().length in 1..80
        Step.USERNAME -> username.matches(Regex("[A-Za-z0-9_]{3,20}"))
        Step.SEX -> sex != null
        Step.BIRTH -> birthDate()?.let { ageOn(it, today) in Rules.MIN_AGE..120 } == true
        Step.PHONE -> phone.matches(Regex("\\+[1-9]\\d{6,14}"))
        Step.COUNTRY -> country.isNotEmpty()
        Step.DOMAIN -> domain != null
        Step.COURSES -> courses.size <= Rules.MAX_ADDITIONAL_COURSES
        Step.CONSENT -> terms && privacy && (!isMinor(today) || parental)
    }

    fun toggleCourse(id: String): Signup = when {
        id in courses -> copy(courses = courses - id)
        courses.size < Rules.MAX_ADDITIONAL_COURSES -> copy(courses = courses + id)
        else -> this
    }
}
