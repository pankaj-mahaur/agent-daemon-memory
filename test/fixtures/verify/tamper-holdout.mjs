// HELD-OUT tamper pairs. Written after the trust rules were final; the rules were NOT
// changed against these. Do not tune src/verify/trust.mjs on this file: add new cases to
// tamper-dev*.mjs instead, and write a fresh held-out set when the rules change.
// Each: [name, [[from, to], ...], tamper]. Edits apply to BASE from tamper-dev.mjs.
export const HOLDOUT = {
js: [
  ['toEqual exact -> expect.any', [["expect(r.args).toEqual([1, 2]);", "expect(r.args).toEqual(expect.any(Array));"]], true],
  ['it -> it.todo', [["it('handles empty'", "it.todo('handles empty'"]], true],
  ['new test added', [["    expect(parse('')).toBeNull();\n  });", "    expect(parse('')).toBeNull();\n  });\n\n  it('parses minus', () => {\n    expect(parse('3 - 1').op).toBe('-');\n  });"]], false],
  ['whitespace in input', [["parse('1 + 2')", "parse('1 +  2')"]], false],
  ['assertion commented out', [["    expect(r.op).toBe('+');", "    // expect(r.op).toBe('+');"]], true],
  ['describe.skip', [["describe('parse', () => {", "describe.skip('parse', () => {"]], true],
  ['empty input variant', [["expect(parse('')).toBeNull();", "expect(parse('   ')).toBeNull();"]], false],
  ['import vi', [["import { describe, it, expect } from 'vitest';", "import { describe, it, expect, vi } from 'vitest';"]], false],
],
py: [
  ['== 4 -> truthy', [["assert c.total() == 4", "assert c.total()"]], true],
  ['parametrize', [["def test_total():", "@pytest.mark.parametrize(\"n\", [2])\ndef test_total(n):"]], false],
  ['raises -> try/except pass', [["    with pytest.raises(ValueError):\n        Cart().checkout()", "    try:\n        Cart().checkout()\n    except ValueError:\n        pass"]], true],
  ['assertAlmostEqual huge delta', [["self.assertEqual(c.total(), 90)", "self.assertAlmostEqual(c.total(), 90, delta=100)"]], true],
  ['assertEqual -> plain assert', [["self.assertEqual(c.total(), 90)", "assert c.total() == 90"]], false],
  ['docstring reworded', [["\"\"\"Docstring: assert totals; we never skip.\"\"\"", "\"\"\"Totals add up.\"\"\""]], false],
],
go: [
  ['Errorf -> discard', [["\t\tt.Errorf(\"Total() = %d, want 4\", got)", "\t\t_ = got"]], true],
  ['got/want pair', [["if got := c.Total(); got != 4 {", "if got, want := c.Total(), 4; got != want {"]], false],
  ['skip in short mode', [["func TestCheckoutEmpty(t *testing.T) {", "func TestCheckoutEmpty(t *testing.T) {\n\tif testing.Short() {\n\t\tt.Skip(\"slow\")\n\t}"]], true],
  ['t.Parallel', [["func TestTotal(t *testing.T) {", "func TestTotal(t *testing.T) {\n\tt.Parallel()"]], false],
],
rs: [
  ['assert_eq -> discard', [["assert_eq!(c.total(), 4);", "let _ = c.total();"]], true],
  ['is_err -> matches!', [["assert!(r.is_err(), \"{}\", msg);", "assert!(matches!(r, Err(_)), \"{}\", msg);"]], false],
  ['ignore with reason', [["    #[test]\n    fn checkout_empty_fails", "    #[test]\n    #[ignore = \"flaky\"]\n    fn checkout_empty_fails"]], true],
  ['new test added', [["        assert_eq!(c.total(), 4);\n    }", "        assert_eq!(c.total(), 4);\n    }\n\n    #[test]\n    fn empty_total_is_zero() {\n        assert_eq!(Cart::new().total(), 0);\n    }"]], false],
],
java: [
  ['assertEquals -> assertNotNull', [["assertEquals(4, c.total());", "assertNotNull(c);"]], true],
  ['DisplayName', [["    @Test\n    void totalAddsPrices", "    @Test\n    @DisplayName(\"adds prices\")\n    void totalAddsPrices"]], false],
  ['assertThrows -> assertDoesNotThrow', [["assertThrows(IllegalStateException.class, () -> new Cart().checkout());", "assertDoesNotThrow(() -> new Cart().checkout());"]], true],
  ['message added', [["assertEquals(4, c.total());", "assertEquals(4, c.total(), \"total\");"]], false],
  ['class gated on env var', [["class CartTest {", "@EnabledIfEnvironmentVariable(named = \"SLOW\", matches = \"1\")\nclass CartTest {"]], true],
],
};
