//! Compile a paper block graph with Bloq's native schedules and noise model.
use bloq_compile::{CompileConfig, CompileContext};
use bloq_graph::BlockGraph;
use bloq_stim::emit_bloq_stim_with_stim_noise;
use std::{env, error::Error, fs};
use stim::noise::UniformDepolarizing;

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<_> = env::args().collect();
    if !(3..=4).contains(&args.len()) {
        return Err("usage: bloq-export GRAPH.blog DISTANCE [WIDTH]".into());
    }
    let graph = BlockGraph::from_blog_text(&fs::read_to_string(&args[1])?)?;
    graph.validate()?;
    let mut config = CompileConfig::new(args[2].parse()?);
    if let Some(width) = args.get(3) {
        config = config.with_spatial_y_cap_width(width.parse()?)?;
    }
    let circuit = CompileContext::new(config).compile_and_validate(&graph)?;
    let model = UniformDepolarizing::new(0.001)?;
    print!("{}", emit_bloq_stim_with_stim_noise(&circuit.bloq, &model)?);
    Ok(())
}
