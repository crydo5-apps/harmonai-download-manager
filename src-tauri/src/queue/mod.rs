use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueueConfig {
    pub max_simultaneous: u32,
    pub running: bool,
    pub paused: bool,
}

impl Default for QueueConfig {
    fn default() -> Self {
        Self {
            max_simultaneous: 3,
            running: true,
            paused: false,
        }
    }
}
