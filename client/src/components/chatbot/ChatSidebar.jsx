import React, { useState } from 'react'
import { exploreOptions } from './chatHistory'

const Icon = ({ name }) => <i className={'fas ' + name} aria-hidden="true" />

export default function ChatSidebar({ name, chats, activeId, busy, drawer, closeRef, storageFailed,
  onClose, onSelect, onQuick, onRename, onRemove }) {
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)

  return <aside className={'chat-sidebar' + (drawer ? ' chat-sidebar-drawer' : '')} id="moksha-chat-history" aria-label="Chat history">
    <div className="chat-sidebar-head">
      <button type="button" className="chat-new" onClick={() => onSelect(null)}><Icon name="fa-plus" /> New Chat</button>
      {drawer && <button type="button" className="chat-icon" ref={closeRef} onClick={() => onClose()} title="Close history" aria-label="Close history"><Icon name="fa-times" /></button>}
    </div>
    <div className="chat-sidebar-scroll">
      <h3>Quick Explore</h3>
      {exploreOptions.map((option) => <button type="button" className="chat-quick" key={option.id} disabled={busy} onClick={() => onQuick(option.prompt)}>
        <Icon name={option.icon} /> {option.short}
      </button>)}
      <div className="chat-history-heading"><h3>Recent Chats</h3>
        {chats.length > 0 && <button type="button" className="chat-icon" title="Clear chat history" aria-label="Clear chat history"
          onClick={() => setConfirm({ id: null })} disabled={busy}><Icon name="fa-trash-alt" /></button>}
      </div>
      {confirm && <div className="chat-delete-confirm" role="group" aria-label="Confirm deletion">
        <p>{confirm.id ? 'Delete this conversation?' : 'Clear all your chats from this browser?'}</p>
        <button type="button" onClick={() => setConfirm(null)}>Cancel</button>
        <button type="button" disabled={busy} onClick={() => { onRemove(confirm.id); setConfirm(null); setEdit(null) }}>Delete</button>
      </div>}
      {!chats.length && <p className="chat-history-empty">Conversations you start will appear here.</p>}
      <ul className="chat-history-list">
        {chats.map((chat) => <li key={chat.id} className={activeId === chat.id ? 'chat-history-active' : ''}>
          {edit?.id === chat.id ? <form onSubmit={(event) => {
            event.preventDefault()
            if (edit.title.trim()) { onRename(chat.id, edit.title.trim()); setEdit(null) }
          }}>
            <input autoFocus value={edit.title} aria-label="Conversation title" maxLength={70}
              onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setEdit(null) } }}
              onChange={(event) => setEdit({ ...edit, title: event.target.value })} />
            <button type="submit" className="chat-icon" title="Save title" aria-label="Save title" disabled={!edit.title.trim()}><Icon name="fa-check" /></button>
            <button type="button" className="chat-icon" title="Cancel rename" aria-label="Cancel rename" onClick={() => setEdit(null)}><Icon name="fa-times" /></button>
          </form> : <>
            <button type="button" className="chat-history-title" title={chat.title} aria-current={activeId === chat.id ? 'true' : undefined} onClick={() => onSelect(chat.id)}>{chat.title}</button>
            <button type="button" className="chat-icon" title="Rename conversation" aria-label={'Rename ' + chat.title}
              onClick={() => { setEdit({ id: chat.id, title: chat.title }); setConfirm(null) }}><Icon name="fa-pen" /></button>
            <button type="button" className="chat-icon" title="Delete conversation" aria-label={'Delete ' + chat.title} disabled={busy}
              onClick={() => { setConfirm({ id: chat.id }); setEdit(null) }}><Icon name="fa-trash-alt" /></button>
          </>}
        </li>)}
      </ul>
    </div>
    <footer className="chat-sidebar-profile"><Icon name="fa-user-circle" />
      <div><strong>{name || 'Guest'}</strong><small>{storageFailed ? 'Chat history could not be saved.' : name ? 'History stored in this browser' : 'History stays in this tab'}</small></div>
    </footer>
  </aside>
}
