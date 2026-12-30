use serde_json::{json, Value};
use std::time::Instant;
use sysinfo::{Disks, Networks, ProcessesToUpdate, System};

pub struct Monitor {
    system: System,
    network: Networks,
    last: Instant,
}
impl Monitor {
    pub fn new() -> Self {
        let mut system = System::new();
        system.refresh_cpu_usage();
        Self {
            system,
            network: Networks::new_with_refreshed_list(),
            last: Instant::now(),
        }
    }
    pub fn sample(&mut self) -> Value {
        let sys = &mut self.system;
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        self.network.refresh(true);
        let seconds = self.last.elapsed().as_secs_f64().max(0.001);
        self.last = Instant::now();
        let mut rx = 0;
        let mut tx = 0;
        for (_, interface) in &self.network {
            rx += interface.received();
            tx += interface.transmitted();
        }
        let pid = sysinfo::Pid::from_u32(std::process::id());
        sys.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
        let process = sys
            .process(pid)
            .map(|p| json!({"memory":p.memory(),"cpu":p.cpu_usage()}));
        json!({"cpu":sys.global_cpu_usage(),"used":sys.used_memory(),"total":sys.total_memory(),"os":System::long_os_version(),"cores":sys.cpus().len(),"rx":rx as f64/seconds,"tx":tx as f64/seconds,"process":process})
    }
}
pub fn disks() -> Value {
    let list = Disks::new_with_refreshed_list();
    json!(list.list().iter().filter(|d|d.total_space()>0).map(|d|json!({"mount":d.mount_point().display().to_string(),"free":d.available_space(),"total":d.total_space()})).collect::<Vec<_>>())
}
