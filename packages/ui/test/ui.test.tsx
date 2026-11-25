import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button, LevelMeter, StatusBadge, Toggle } from '../src';

describe('Button', () => {
  it('defaults to type="button" and forwards clicks', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Start</Button>);
    const btn = screen.getByRole('button', { name: 'Start' });
    expect(btn).toHaveAttribute('type', 'button');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('StatusBadge', () => {
  it('exposes the status for styling and testing', () => {
    render(<StatusBadge status="planned">Planned for Phase 3</StatusBadge>);
    expect(screen.getByText('Planned for Phase 3').closest('[data-status]')).toHaveAttribute('data-status', 'planned');
  });
});

describe('Toggle', () => {
  it('is an accessible labelled switch', () => {
    const onChange = vi.fn();
    render(<Toggle label="High contrast" hint="Stronger borders" checked={false} onCheckedChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'High contrast' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('LevelMeter', () => {
  it('renders an accessible meter even without canvas support', () => {
    render(<LevelMeter label="Input level" active={false} read={() => null} />);
    expect(screen.getByRole('meter', { name: 'Input level' })).toBeInTheDocument();
  });
});
