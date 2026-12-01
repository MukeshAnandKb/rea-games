use std::io::Write;
use std::process::{Command, Stdio};

fn run(stdin: &str) -> (bool, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_bird-runner"))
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

const TAPE: &str = "[0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5]";

#[test]
fn a_good_case_runs() {
    let (ok, out) = run(&format!(
        r#"{{"tape":{TAPE},"inputs":[{{"dt":16,"click":true}},{{"dt":16}}]}}"#
    ));
    assert!(ok);
    assert!(out.contains("\"trace\""));
}

#[test]
fn missing_or_ill_typed_fields_are_errors() {
    for (what, inputs) in [
        ("null input", "[null]"),
        ("input is not an object", "[5]"),
        ("missing dt", r#"[{}]"#),
        ("dt is a string", r#"[{"dt":"16"}]"#),
        ("click is a number", r#"[{"dt":16,"click":1}]"#),
        ("click is null", r#"[{"dt":16,"click":null}]"#),
    ] {
        let (ok, out) = run(&format!(r#"{{"tape":{TAPE},"inputs":{inputs}}}"#));
        assert!(!ok, "{what}: runner accepted it");
        assert!(out.is_empty(), "{what}: runner printed a trace");
    }
}
