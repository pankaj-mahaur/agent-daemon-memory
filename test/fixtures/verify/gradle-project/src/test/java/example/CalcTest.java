package example;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;

class CalcTest {
    @Test
    void adds() {
        assertEquals(5, Calc.add(2, 3));
    }

    @Test
    void addsNegatives() {
        assertEquals(-5, Calc.add(-2, -3));
    }

    @Test
    @Disabled("not written yet")
    void later() {}
}
