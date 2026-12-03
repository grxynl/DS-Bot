import { createContext, useContext } from 'react'

// A stack route can remain focused while a workbench tab covers it.
export const ChatVisibility = createContext(true)
export const useChatVisibility = () => useContext(ChatVisibility)
