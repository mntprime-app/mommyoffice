// Test-only mock of 'next/link'.
import React from 'react';
export default function Link({ href, children, ...rest }) {
  return React.createElement('a', { href, ...rest }, children);
}
