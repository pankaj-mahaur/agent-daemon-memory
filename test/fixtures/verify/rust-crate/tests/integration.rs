use calc::add;

#[test]
fn adds_negatives() {
    assert_eq!(add(-2, -3), -5);
}
