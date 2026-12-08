pub fn id() -> u8 { 1 }

#[cfg(test)]
mod tests {
    #[test]
    fn it_works() {
        assert_eq!(super::id(), 1);
    }
}
