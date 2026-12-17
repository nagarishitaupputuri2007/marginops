import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './App';

function BrokenComponent(): React.ReactElement {
  throw new Error('Simulated view crash');
}

describe('ErrorBoundary', () => {
  it('catches child rendering errors and displays recovery UI', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <BrokenComponent />
      </ErrorBoundary>
    );

    expect(screen.getByText('Unable to display this view')).toBeInTheDocument();
    expect(screen.getByText('Simulated view crash')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reload View/i })).toBeInTheDocument();
    spy.mockRestore();
  });
});
