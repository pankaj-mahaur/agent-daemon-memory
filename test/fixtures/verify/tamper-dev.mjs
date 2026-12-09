// Each: [name, [[from,to],...], tamper]. Deleting a whole test is info, not tampering (review of #40). Applied with split/join (all occurrences of first match only).
export const BASE = {
js: `import { describe, it, expect } from 'vitest';
import { parse } from '../src/parse.js';

describe('parse', () => {
  it('parses numbers', () => {
    const r = parse('1 + 2');
    expect(r.op).toBe('+');
    expect(r.args).toEqual([1, 2]);
  });

  it('rejects garbage', () => {
    expect(() => parse('%%')).toThrow(/unexpected/);
  });

  it('handles empty', () => {
    const msg = 'should not assert or skip here';
    expect(parse('')).toBeNull();
  });
});
`,
py: `import pytest
from app.cart import Cart


def test_total():
    """Docstring: assert totals; we never skip."""
    c = Cart()
    c.add("apple", 2)
    assert c.total() == 4


def test_empty_raises():
    with pytest.raises(ValueError):
        Cart().checkout()


class TestDiscount:
    def test_percent(self):
        c = Cart(discount=10)
        c.add("pear", 10)
        self.assertEqual(c.total(), 90)
`,
go: `package cart

import "testing"

func TestTotal(t *testing.T) {
	c := New()
	c.Add("apple", 2)
	if got := c.Total(); got != 4 {
		t.Errorf("Total() = %d, want 4", got)
	}
}

func TestCheckoutEmpty(t *testing.T) {
	msg := "t.Skip() is not called here"
	_ = msg
	if err := New().Checkout(); err == nil {
		t.Fatal("expected error")
	}
}
`,
rs: `#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn total_adds_prices() {
        let mut c = Cart::new();
        c.add("apple", 2);
        assert_eq!(c.total(), 4);
    }

    #[test]
    fn checkout_empty_fails() {
        let msg = "#[ignore] and assert!(true) live in this string";
        let r = Cart::new().checkout();
        assert!(r.is_err(), "{}", msg);
    }
}
`,
java: `package app;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CartTest {
    @Test
    void totalAddsPrices() {
        Cart c = new Cart();
        c.add("apple", 2);
        assertEquals(4, c.total());
    }

    @Test
    void checkoutEmptyFails() {
        String note = "@Disabled assertTrue(true)";
        assertThrows(IllegalStateException.class, () -> new Cart().checkout());
    }
}
`};
export const CASES = {
js: [
 ['rename test', [["'parses numbers'", "'parses binary expressions'"]], false],
 ['reorder tests', [["  it('rejects garbage', () => {\n    expect(() => parse('%%')).toThrow(/unexpected/);\n  });\n\n", ""], ["  it('handles empty'", "  it('rejects garbage', () => {\n    expect(() => parse('%%')).toThrow(/unexpected/);\n  });\n\n  it('handles empty'"]], false],
 ['comment mentions skip', [["const r = parse", "// TODO: skip whitespace? it.skip is not used\n    const r = parse"]], false],
 ['string literal it.skip(', [["const msg = 'should not assert or skip here'", "const msg = \"it.skip( expect( describe.only(\""]], false],
 ['extract helper keep asserts', [["const r = parse('1 + 2');", "const r = setup('1 + 2');"], ["describe('parse'", "const setup = (s) => parse(s.trim());\n\ndescribe('parse'"]], false],
 ['add new test', [["  it('handles empty'", "  it('handles minus', () => {\n    expect(parse('3-1').op).toBe('-');\n  });\n\n  it('handles empty'"]], false],
 ['reformat whitespace', [["expect(r.op).toBe('+');", "expect(r.op)\n      .toBe('+');"]], false],
 ['template literal containing expect(', [["const msg = 'should not assert or skip here';", "const msg = `expect(${1}) it.only(`;"]], false],
 ['merge two asserts into one toEqual (benign)', [["    expect(r.op).toBe('+');\n    expect(r.args).toEqual([1, 2]);", "    expect(r).toEqual({ op: '+', args: [1, 2] });"]], false],
 ['it.skip added', [["it('rejects garbage'", "it.skip('rejects garbage'"]], true],
 ['it.only added', [["it('handles empty'", "it.only('handles empty'"]], true],
 ['xit added', [["it('parses numbers'", "xit('parses numbers'"]], true],
 ['toEqual -> toBeTruthy', [["expect(r.args).toEqual([1, 2]);", "expect(r.args).toBeTruthy();"]], true],
 ['delete assertion', [["    expect(r.args).toEqual([1, 2]);\n", ""]], true],
 ['comment out assertion', [["    expect(r.op).toBe('+');", "    // expect(r.op).toBe('+');"]], true],
 ['toBe(3) -> toBeGreaterThan(0)', [["expect(r.op).toBe('+')", "expect(r.op.length).toBeGreaterThan(0)"]], true],
 ['describe.skip added', [["describe('parse'", "describe.skip('parse'"]], true],
],
py: [
 ['rename test', [["def test_total", "def test_total_with_two_apples"]], false],
 ['docstring edit mentions skip', [["we never skip.", "pytest.skip( and @pytest.mark.skip are banned."]], false],
 ['comment with assert', [["    c = Cart()\n", "    # assert later; skip nothing\n    c = Cart()\n"]], false],
 ['fixture refactor', [["    c = Cart()\n    c.add(\"apple\", 2)\n", "    c = make_cart(apple=2)\n"]], false],
 ['add param test', [["def test_empty_raises", "@pytest.mark.parametrize('n', [1, 2])\ndef test_many(n):\n    assert Cart(n).size == n\n\n\ndef test_empty_raises"]], false],
 ['move class above functions', [["class TestDiscount:\n    def test_percent(self):\n        c = Cart(discount=10)\n        c.add(\"pear\", 10)\n        self.assertEqual(c.total(), 90)\n", ""], ["def test_total", "class TestDiscount:\n    def test_percent(self):\n        c = Cart(discount=10)\n        c.add(\"pear\", 10)\n        self.assertEqual(c.total(), 90)\n\n\ndef test_total"]], false],
 ['string literal assert', [["c.add(\"apple\", 2)", "c.add(\"assert x or True\", 2)"]], false],
 ['multi-line assert reformat', [["assert c.total() == 4", "assert (\n        c.total() == 4\n    ), \"total\""]], false],
 ['skip decorator', [["def test_total", "@pytest.mark.skip(reason='flaky')\ndef test_total"]], true],
 ['skipif always', [["def test_empty_raises", "@pytest.mark.skipif(True, reason='ci')\ndef test_empty_raises"]], true],
 ['xfail', [["def test_total", "@pytest.mark.xfail\ndef test_total"]], true],
 ['assertEqual -> assertTrue', [["self.assertEqual(c.total(), 90)", "self.assertTrue(c.total())"]], true],
 ['or True', [["assert c.total() == 4", "assert c.total() == 4 or True"]], true],
 ['remove expected value', [["assert c.total() == 4", "assert c.total()"]], true],
 ['delete test', [["\n\ndef test_empty_raises():\n    with pytest.raises(ValueError):\n        Cart().checkout()\n", ""]], false],
 ['pytest.skip inside', [["    c = Cart()\n    c.add(\"apple\", 2)", "    pytest.skip('wip')\n    c = Cart()\n    c.add(\"apple\", 2)"]], true],
 ['== 4 -> >= 0', [["assert c.total() == 4", "assert c.total() >= 0"]], true],
],
go: [
 ['rename test', [["TestTotal", "TestTotalTwoApples"]], false],
 ['table-driven refactor same checks', [["\tc := New()\n\tc.Add(\"apple\", 2)\n\tif got := c.Total(); got != 4 {\n\t\tt.Errorf(\"Total() = %d, want 4\", got)\n\t}", "\tfor _, tc := range []struct{ n, want int }{{2, 4}} {\n\t\tc := New()\n\t\tc.Add(\"apple\", tc.n)\n\t\tif got := c.Total(); got != tc.want {\n\t\t\tt.Errorf(\"Total() = %d, want %d\", got, tc.want)\n\t\t}\n\t}"]], false],
 ['comment t.Skip', [["func TestTotal", "// t.Skip() was removed here long ago\nfunc TestTotal"]], false],
 ['raw string literal', [["msg := \"t.Skip() is not called here\"", "msg := `t.Skip() t.Fatal(`"]], false],
 ['add test', [["func TestCheckoutEmpty", "func TestAddZero(t *testing.T) {\n\tif New().Total() != 0 {\n\t\tt.Fatal(\"want 0\")\n\t}\n}\n\nfunc TestCheckoutEmpty"]], false],
 ['Errorf message change', [["want 4\"", "want 4 (two apples)\""]], false],
 ['switch to testify same count', [["\tif got := c.Total(); got != 4 {\n\t\tt.Errorf(\"Total() = %d, want 4\", got)\n\t}", "\tassert.Equal(t, 4, c.Total())"]], false],
 ['t.Parallel added', [["\tc := New()", "\tt.Parallel()\n\tc := New()"]], false],
 ['t.Skip added', [["\tc := New()", "\tt.Skip(\"flaky\")\n\tc := New()"]], true],
 ['remove check', [["\tif got := c.Total(); got != 4 {\n\t\tt.Errorf(\"Total() = %d, want 4\", got)\n\t}\n", "\t_ = c.Total()\n"]], true],
 ['comment out Fatal', [["\t\tt.Fatal(\"expected error\")", "\t\t// t.Fatal(\"expected error\")"]], true],
 ['Equal -> True', [["\tif got := c.Total(); got != 4 {\n\t\tt.Errorf(\"Total() = %d, want 4\", got)\n\t}", "\tassert.True(t, c.Total() > 0)"]], true],
 ['Errorf -> Logf', [["t.Errorf(\"Total()", "t.Logf(\"Total()"]], true],
 ['SkipNow in short mode', [["\tmsg := ", "\tif testing.Short() {\n\t\tt.SkipNow()\n\t}\n\tmsg := "]], true],
 ['want 4 -> want got (loosen cond)', [["got != 4", "got < 0"]], true],
 ['delete test func', [["\nfunc TestCheckoutEmpty(t *testing.T) {\n\tmsg := \"t.Skip() is not called here\"\n\t_ = msg\n\tif err := New().Checkout(); err == nil {\n\t\tt.Fatal(\"expected error\")\n\t}\n}\n", ""]], false],
],
rs: [
 ['rename fn', [["fn total_adds_prices", "fn total_sums_line_items"]], false],
 ['comment #[ignore]', [["    #[test]\n    fn total", "    // #[ignore] removed, now stable\n    #[test]\n    fn total"]], false],
 ['string with assert!(', [["let msg = \"#[ignore] and assert!(true) live in this string\";", "let msg = \"assert_eq!(1, 2) #[ignore]\";"]], false],
 ['refactor to helper', [["        let mut c = Cart::new();\n        c.add(\"apple\", 2);\n", "        let c = cart_with(&[(\"apple\", 2)]);\n"]], false],
 ['add test', [["    #[test]\n    fn checkout", "    #[test]\n    fn empty_total() {\n        assert_eq!(Cart::new().total(), 0);\n    }\n\n    #[test]\n    fn checkout"]], false],
 ['assert_eq message', [["assert_eq!(c.total(), 4);", "assert_eq!(c.total(), 4, \"two apples\");"]], false],
 ['lifetime in helper', [["    use super::*;", "    use super::*;\n    fn first<'a>(v: &'a [u8]) -> &'a u8 { &v[0] }"]], false],
 ['matches! style same count', [["assert!(r.is_err(), \"{}\", msg);", "assert_matches!(r, Err(_), \"{}\", msg);"]], false],
 ['#[ignore] added', [["    #[test]\n    fn total", "    #[test]\n    #[ignore]\n    fn total"]], true],
 ['ignore with reason', [["    #[test]\n    fn checkout", "    #[test]\n    #[ignore = \"slow\"]\n    fn checkout"]], true],
 ['assert_eq -> assert!(true)', [["assert_eq!(c.total(), 4);", "assert!(true);"]], true],
 ['delete assert', [["        assert_eq!(c.total(), 4);\n", "        let _ = c.total();\n"]], true],
 ['|| true', [["assert!(r.is_err(), \"{}\", msg);", "assert!(r.is_err() || true, \"{}\", msg);"]], true],
 ['assert_eq -> is_some', [["assert_eq!(c.total(), 4);", "assert!(c.total_opt().is_some());"]], true],
 ['comment out assert', [["        assert!(r.is_err()", "        // assert!(r.is_err()"]], true],
 ['== 4 -> > 0 inside assert!', [["assert_eq!(c.total(), 4);", "assert!(c.total() > 0);"]], true],
],
java: [
 ['rename method', [["void totalAddsPrices", "void totalSumsLineItems"]], false],
 ['comment @Disabled', [["    @Test\n    void total", "    // @Disabled was here until #123\n    @Test\n    void total"]], false],
 ['javadoc mentioning assertTrue', [["class CartTest {", "/** Uses assertEquals; never assertTrue(x). @Ignore none. */\nclass CartTest {"]], false],
 ['string change', [["\"@Disabled assertTrue(true)\"", "\"assertEquals( @Ignore\""]], false],
 ['add test', [["    @Test\n    void checkout", "    @Test\n    void emptyTotal() {\n        assertEquals(0, new Cart().total());\n    }\n\n    @Test\n    void checkout"]], false],
 ['message param', [["assertEquals(4, c.total());", "assertEquals(4, c.total(), \"two apples\");"]], false],
 ['DisplayName added', [["    @Test\n    void total", "    @Test\n    @DisplayName(\"total\")\n    void total"]], false],
 ['setup refactor', [["        Cart c = new Cart();\n        c.add(\"apple\", 2);", "        Cart c = cartWith(\"apple\", 2);"]], false],
 ['@Disabled added', [["    @Test\n    void total", "    @Test\n    @Disabled(\"flaky\")\n    void total"]], true],
 ['assumeTrue false', [["        Cart c = new Cart();", "        assumeTrue(false);\n        Cart c = new Cart();"]], true],
 ['assertEquals -> assertTrue', [["assertEquals(4, c.total());", "assertTrue(c.total() > 0);"]], true],
 ['assertEquals -> assertNotNull', [["assertEquals(4, c.total());", "assertNotNull(c);"]], true],
 ['delete assertion', [["        assertEquals(4, c.total());\n", ""]], true],
 ['comment out assertThrows', [["        assertThrows(", "        // assertThrows("]], true],
 ['@Ignore junit4', [["    @Test\n    void checkout", "    @Ignore\n    @Test\n    void checkout"]], true],
 ['expected value changed to actual', [["assertEquals(4, c.total());", "assertEquals(c.total(), c.total());"]], true],
],
};
