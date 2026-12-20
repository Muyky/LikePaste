#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OverlayMode {
    Idle,
    Toast,
    SmartAction,
    ImageQuickAccess,
    DragGhost,
    PopupMenu,
}

impl OverlayMode {
    #[allow(dead_code)]
    pub fn as_str(self) -> &'static str {
        match self {
            OverlayMode::Idle => "idle",
            OverlayMode::Toast => "toast",
            OverlayMode::SmartAction => "smart-action",
            OverlayMode::ImageQuickAccess => "image-quick-access",
            OverlayMode::DragGhost => "drag-ghost",
            OverlayMode::PopupMenu => "popup-menu",
        }
    }

    pub fn priority(self) -> u8 {
        match self {
            OverlayMode::Idle => 0,
            OverlayMode::Toast => 1,
            OverlayMode::SmartAction => 2,
            OverlayMode::ImageQuickAccess => 2,
            OverlayMode::DragGhost => 3,
            OverlayMode::PopupMenu => 4,
        }
    }
}

pub struct OverlayCoordinator {
    mode: OverlayMode,
    gen: u64,
}

impl OverlayCoordinator {
    pub const fn new() -> Self {
        Self {
            mode: OverlayMode::Idle,
            gen: 0,
        }
    }

    pub fn mode(&self) -> OverlayMode {
        self.mode
    }

    pub fn gen(&self) -> u64 {
        self.gen
    }

    /// Attempts to acquire the unified overlay for `next`.
    /// Returns `None` when a strictly higher-priority mode is currently active.
    pub fn try_acquire(&mut self, next: OverlayMode) -> Option<u64> {
        if next.priority() < self.mode.priority() {
            return None;
        }
        self.mode = next;
        self.gen = self.gen.saturating_add(1);
        Some(self.gen)
    }

    /// Releases the overlay back to `Idle` only if `expected_mode` and optional `expected_gen` match.
    /// Returns `Some(new_gen)` on success or `None` if nothing was released.
    pub fn try_release(&mut self, expected_mode: OverlayMode, expected_gen: Option<u64>) -> Option<u64> {
        if self.mode != expected_mode {
            return None;
        }
        if let Some(g) = expected_gen {
            if self.gen != g {
                return None;
            }
        }
        self.mode = OverlayMode::Idle;
        self.gen = self.gen.saturating_add(1);
        Some(self.gen)
    }

    pub fn force_idle(&mut self) -> u64 {
        self.mode = OverlayMode::Idle;
        self.gen = self.gen.saturating_add(1);
        self.gen
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toast_does_not_clobber_higher_priority_overlay() {
        let mut coord = OverlayCoordinator::new();
        let qa_gen = coord.try_acquire(OverlayMode::ImageQuickAccess).unwrap();
        assert_eq!(coord.mode(), OverlayMode::ImageQuickAccess);
        assert!(coord.try_acquire(OverlayMode::Toast).is_none());
        assert_eq!(coord.mode(), OverlayMode::ImageQuickAccess);
        assert_eq!(coord.gen(), qa_gen);
    }

    #[test]
    fn popup_menu_preempts_image_qa_and_toast() {
        let mut coord = OverlayCoordinator::new();
        let _ = coord.try_acquire(OverlayMode::Toast).unwrap();
        let _ = coord.try_acquire(OverlayMode::ImageQuickAccess).unwrap();
        let menu_gen = coord.try_acquire(OverlayMode::PopupMenu).unwrap();
        assert_eq!(coord.mode(), OverlayMode::PopupMenu);
        assert_eq!(coord.gen(), menu_gen);
        assert!(coord.try_acquire(OverlayMode::DragGhost).is_none());
    }

    #[test]
    fn stale_timer_gen_cannot_hide_newer_overlay() {
        let mut coord = OverlayCoordinator::new();
        let g1 = coord.try_acquire(OverlayMode::Toast).unwrap();
        let g2 = coord.try_acquire(OverlayMode::Toast).unwrap();
        assert!(coord.try_release(OverlayMode::Toast, Some(g1)).is_none());
        assert_eq!(coord.mode(), OverlayMode::Toast);
        let next = coord.try_release(OverlayMode::Toast, Some(g2)).unwrap();
        assert!(next > g2);
        assert_eq!(coord.mode(), OverlayMode::Idle);
    }

    #[test]
    fn smart_action_and_image_qa_replace_each_other() {
        let mut coord = OverlayCoordinator::new();
        let g1 = coord.try_acquire(OverlayMode::SmartAction).unwrap();
        let g2 = coord.try_acquire(OverlayMode::ImageQuickAccess).unwrap();
        assert!(g2 > g1);
        assert_eq!(coord.mode(), OverlayMode::ImageQuickAccess);
        assert!(coord.try_release(OverlayMode::SmartAction, None).is_none());
        assert!(coord.try_release(OverlayMode::ImageQuickAccess, Some(g2)).is_some());
        assert_eq!(coord.mode(), OverlayMode::Idle);
    }

    #[test]
    fn drag_ghost_cannot_preempt_popup_menu_or_release_it() {
        let mut coord = OverlayCoordinator::new();
        let menu_gen = coord.try_acquire(OverlayMode::PopupMenu).unwrap();
        assert!(coord.try_acquire(OverlayMode::DragGhost).is_none());
        assert!(coord.try_release(OverlayMode::DragGhost, None).is_none());
        assert_eq!(coord.mode(), OverlayMode::PopupMenu);
        assert_eq!(coord.gen(), menu_gen);
    }
}
