import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Login from './pages/Login.jsx';

describe('Login', () => {
  it('renders sign in form', () => {
    render(<Login api="http://localhost:8443" onLogin={() => {}} />);
    expect(screen.getByText(/NEXUS SERVER OS/i)).toBeTruthy();
  });
});