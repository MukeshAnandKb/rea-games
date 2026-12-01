use std::io::Write;
use std::process::{Command, Stdio};

fn run(stdin: &str) -> (bool, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_dino-runner"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(stdin.as_bytes())
        .unwrap();
    let out = child.wait_with_output().unwrap();
    (
        out.status.success(),
        String::from_utf8_lossy(&out.stdout).into_owned(),
    )
}

#[test]
fn a_good_case_runs() {
    let (ok, out) = run(r#"{"tape":[],"clock0":1000,"inputs":[{"dt":16,"jump":true},{"dt":16}]}"#);
    assert!(ok);
    assert!(out.contains("\"trace\""));
}

#[test]
fn missing_or_ill_typed_fields_are_errors() {
    for (what, case) in [
        ("missing clock0", r#"{"tape":[],"inputs":[]}"#),
        (
            "clock0 is a string",
            r#"{"tape":[],"clock0":"1000","inputs":[]}"#,
        ),
        ("null input", r#"{"tape":[],"clock0":1000,"inputs":[null]}"#),
        ("missing dt", r#"{"tape":[],"clock0":1000,"inputs":[{}]}"#),
        (
            "dt is a string",
            r#"{"tape":[],"clock0":1000,"inputs":[{"dt":"16"}]}"#,
        ),
        (
            "jump is a string",
            r#"{"tape":[],"clock0":1000,"inputs":[{"dt":16,"jump":"yes"}]}"#,
        ),
        (
            "animEnd is null",
            r#"{"tape":[],"clock0":1000,"inputs":[{"dt":16,"animEnd":null}]}"#,
        ),
    ] {
        let (ok, out) = run(case);
        assert!(!ok, "{what}: runner accepted it");
        assert!(out.is_empty(), "{what}: runner printed a trace");
    }
}
