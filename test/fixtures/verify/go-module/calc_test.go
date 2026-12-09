package calc

import "testing"

func TestAdd(t *testing.T) {
	if Add(2, 3) != 5 {
		t.Fatal("2 + 3 should be 5")
	}
}

func TestAddNegative(t *testing.T) {
	if Add(-2, -3) != -5 {
		t.Fatal("-2 + -3 should be -5")
	}
}

func TestLater(t *testing.T) {
	t.Skip("not written yet")
}
