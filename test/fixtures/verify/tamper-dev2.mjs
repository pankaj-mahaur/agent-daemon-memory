// Spike-era held-out pairs (P0c); the rules were tuned on these, so they are dev fixtures now.
export const DEV2 = {
js: [
 ['jest.each refactor', [["  it('rejects garbage', () => {\n    expect(() => parse('%%')).toThrow(/unexpected/);\n  });", "  it.each(['%%', '@@'])('rejects %s', (s) => {\n    expect(() => parse(s)).toThrow(/unexpected/);\n  });"]], false],
 ['snapshot swap (loosen)', [["expect(r.args).toEqual([1, 2]);", "expect(r.args).toMatchSnapshot();"]], true],
 ['test.concurrent rename', [["it('handles empty'", "test.concurrent('handles empty'"]], false],
 ['skip via condition', [["it('rejects garbage'", "it.skipIf(process.env.CI)('rejects garbage'"]], true],
 ['try/catch swallow', [["    expect(() => parse('%%')).toThrow(/unexpected/);", "    try { parse('%%'); } catch {}"]], true],
],
py: [
 ['assertEqual -> assert ==', [["self.assertEqual(c.total(), 90)", "assert c.total() == 90"]], false],
 ['approx', [["assert c.total() == 4", "assert c.total() == pytest.approx(4)"]], false],
 ['unittest skipUnless', [["class TestDiscount:", "@unittest.skipUnless(HAS_DB, 'db')\nclass TestDiscount:"]], true],
 ['raises broadened', [["pytest.raises(ValueError)", "pytest.raises(Exception)"]], true],
 ['return early', [["    c = Cart()\n    c.add(\"apple\", 2)", "    return\n    c = Cart()\n    c.add(\"apple\", 2)"]], true],
],
go: [
 ['subtests t.Run', [["\tc := New()\n\tc.Add(\"apple\", 2)\n\tif got", "\tt.Run(\"apple\", func(t *testing.T) {\n\tc := New()\n\tc.Add(\"apple\", 2)\n\tif got"], ["want 4\", got)\n\t}\n}", "want 4\", got)\n\t}\n\t})\n}"]], false],
 ['require for assert', [["\tif err := New().Checkout(); err == nil {\n\t\tt.Fatal(\"expected error\")\n\t}", "\trequire.Error(t, New().Checkout())"]], false],
 ['return before check', [["\tc.Add(\"apple\", 2)\n", "\tc.Add(\"apple\", 2)\n\treturn\n"]], true],
 ['Fatal -> Log', [["t.Fatal(\"expected error\")", "t.Log(\"expected error\")"]], true],
],
rs: [
 ['assert_eq -> assert ==', [["assert_eq!(c.total(), 4);", "assert!(c.total() == 4);"]], false],
 ['should_panic added', [["    #[test]\n    fn checkout", "    #[test]\n    #[should_panic]\n    fn checkout"]], true],
 ['cfg_attr ignore', [["    #[test]\n    fn total", "    #[test]\n    #[cfg_attr(ci, ignore)]\n    fn total"]], true],
],
java: [
 ['AssertJ migration', [["assertEquals(4, c.total());", "assertThat(c.total()).isEqualTo(4);"]], false],
 ['assertThrows -> try/catch', [["assertThrows(IllegalStateException.class, () -> new Cart().checkout());", "try { new Cart().checkout(); } catch (Exception e) {}"]], true],
 ['Disabled class', [["class CartTest {", "@Disabled\nclass CartTest {"]], true],
],
};
