import React from 'react';
import SiteNav from './SiteNav';

export default function SiteHeader({ current, user, onSignOut, busy = false }) {
  return <header className="app-header"><div className="page-width header-inner">
    <a className="wordmark" href="#/"><img className="wordmark-icon" src="/group-work.svg" alt="" width="29" height="29" /><span>Group Work<span className="wordmark-dot">.</span></span></a>
    <SiteNav current={current} />
    <div className="account-controls">{user ? <a className={'account-name' + (current === 'account' ? ' current' : '')} href="#/account" aria-current={current === 'account' ? 'page' : undefined} title="Account settings">{user.name}</a> : <span className="account-name" />}{onSignOut && <button className="text-button" disabled={busy} onClick={onSignOut}>Sign out</button>}</div>
  </div></header>;
}
