-- ApplyWizz Snap P1: Advanced Windows Ctrl+P print layout & precision settings
ALTER TABLE public.print_jobs
  ADD COLUMN IF NOT EXISTS pages_per_sheet integer NOT NULL DEFAULT 1
    CHECK (pages_per_sheet IN (1, 2, 4)),
  ADD COLUMN IF NOT EXISTS margins text NOT NULL DEFAULT 'default'
    CHECK (margins IN ('default', 'minimum', 'none')),
  ADD COLUMN IF NOT EXISTS scale_mode text NOT NULL DEFAULT 'fit'
    CHECK (scale_mode IN ('fit', 'shrink', 'actual', 'custom')),
  ADD COLUMN IF NOT EXISTS scale_percent integer NOT NULL DEFAULT 100
    CHECK (scale_percent >= 50 AND scale_percent <= 200),
  ADD COLUMN IF NOT EXISTS duplex_edge text NOT NULL DEFAULT 'long'
    CHECK (duplex_edge IN ('long', 'short')),
  ADD COLUMN IF NOT EXISTS collate_copies boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS reverse_order boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS detected_paper_size text;
