package com.songtechnologies.sabitou.domain

import java.time.LocalDate
import kotlin.test.*

class RulesTest {
    @Test fun points() = assertEquals(listOf(1, 2, 2, 5, 5, 10), listOf(10, 11, 100, 101, 200, 201).map(Rules::pointsPerAnswer))
    @Test fun passMark() { assertTrue(Rules.isPassed(4, 5)); assertFalse(Rules.isPassed(7, 10)) }
    @Test fun leagues() { assertEquals(League.NOOB, League.forStars(1999)); assertEquals(League.GOLD, League.forStars(10000)) }
    @Test fun perfectRound() = assertEquals(30, Rules.competitionStars(10))
    @Test fun signs() {
        assertEquals(Sign.ARIES, Sign.of(LocalDate.of(2000, 4, 19)))
        assertEquals(Sign.CAPRICORN, Sign.of(LocalDate.of(2000, 12, 22)))
    }
}
