package com.songtechnologies.sabitou.domain

import java.time.LocalDate
import java.time.Period

/** Defaults from the Project Overview. The server configuration overrides them and decides every result. */
object Rules {
    const val MASTER_LEVEL = 200
    const val MAX_ADDITIONAL_COURSES = 3
    const val MAX_BIO_LENGTH = 160
    const val MAX_MESSAGE_LENGTH = 500
    const val MIN_AGE = 13

    fun pointsPerAnswer(level: Int) = when {
        level <= 10 -> 1
        level <= 100 -> 2
        level <= 200 -> 5
        else -> 10
    }

    fun questionsPerLevel(level: Int) = if (level < 10) 5 else 10

    /** 80% or more. Integer maths avoids rounding errors. */
    fun isPassed(correct: Int, total: Int) = total > 0 && correct * 5 >= total * 4

    fun competitionStars(correct: Int) = correct * 2 + if (correct == 10) 10 else 0
}

enum class League(val threshold: Int) {
    NOOB(0), SAVVY(2_000), BRONZE(5_000), SILVER(8_000), GOLD(10_000);

    companion object {
        fun forStars(stars: Int) = entries.last { stars >= it.threshold }
    }
}

enum class Sign {
    CAPRICORN, AQUARIUS, PISCES, ARIES, TAURUS, GEMINI, CANCER, LEO, VIRGO, LIBRA, SCORPIO, SAGITTARIUS;

    companion object {
        /** First day of the next sign, for January to December. */
        private val cutoffs = intArrayOf(20, 19, 21, 20, 21, 21, 23, 23, 23, 23, 22, 22)

        fun of(birth: LocalDate): Sign {
            val month = birth.monthValue - 1
            val shift = if (birth.dayOfMonth >= cutoffs[month]) 1 else 0
            return entries[(month + shift) % 12]
        }
    }
}

fun ageOn(birth: LocalDate, today: LocalDate) = Period.between(birth, today).years
