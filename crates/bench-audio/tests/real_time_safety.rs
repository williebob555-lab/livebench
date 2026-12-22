//! The audio callbacks must not allocate. This counts every allocation.

use bench_audio::input::input;
use bench_audio::output::output;
use bench_audio::{Demand, MAX_SOURCES};
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::Arc;

struct Counting;

thread_local! {
    static COUNT: Cell<usize> = const { Cell::new(0) };
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        COUNT.with(|c| c.set(c.get() + 1));
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, pointer: *mut u8, layout: Layout) {
        COUNT.with(|c| c.set(c.get() + 1));
        unsafe { System.dealloc(pointer, layout) }
    }
}

#[global_allocator]
static ALLOCATOR: Counting = Counting;

fn allocations(work: impl FnOnce()) -> usize {
    let before = COUNT.with(Cell::get);
    work();
    COUNT.with(Cell::get) - before
}

#[test]
fn callbacks_and_ports_never_allocate() {
    let heard = Arc::default();
    let (mut port, renderer) = output(48_000, Arc::clone(&heard));
    let mut renderer = renderer.for_device(44_100);
    renderer.shared().set_connected(true);
    renderer.shared().set_volume_db(-6.0);
    renderer.shared().set_microphone_live(true);
    let (mut microphone, capture) = input(48_000, heard);
    let mut capture = capture.for_device(44_100);
    capture.shared().set_connected(true);

    let recorded = [0.3f32; 2 * 441];
    let mut speaker = [0f32; 2 * 441];
    let mut frames = [[0f32; 2]; 4096];
    let mut sources = [[0f32; MAX_SOURCES]; 4096];
    // The first call notices the new device and sizes its filter for it.
    microphone.pull(&mut frames[..1]);

    let count = allocations(|| {
        for round in 0..2000 {
            let speed = if round % 200 < 150 { 1.0 } else { 0.3 };
            port.set_transport(round % 300 < 280, speed);
            microphone.set_live(speed == 1.0);
            if round % 170 == 0 {
                port.flush();
                renderer.shared().request_test_sound();
            }
            capture.write(&recorded, 2);
            if let Demand::Frames(count) = port.demand() {
                let count = count.min(frames.len());
                microphone.pull(&mut frames[..count]);
                for (source, frame) in sources.iter_mut().zip(&frames[..count]) {
                    source[0] = frame[0] * 40.0;
                    source[7] = if round == 700 { f32::NAN } else { frame[1] };
                }
                port.push(&sources[..count]);
            }
            renderer.render(&mut speaker, 2);
            renderer.shared().take_levels();
        }
    });
    assert_eq!(count, 0);
    assert!(renderer.shared().faults() > 0);
}
