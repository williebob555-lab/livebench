//! Prints every model as JSON, for parts catalogs and their tests.

fn main() {
    let all: Vec<_> = bench_engine::models().collect();
    let common = bench_engine::COMMON_STATES;
    let doc = serde_json::json!({ "common_states": common, "models": all });
    println!("{}", serde_json::to_string_pretty(&doc).expect("models serialise"));
}
