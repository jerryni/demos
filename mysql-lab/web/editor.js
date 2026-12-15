import {EditorState, Compartment} from '@codemirror/state'
import {EditorView, lineNumbers, keymap, highlightActiveLine, highlightActiveLineGutter, drawSelection} from '@codemirror/view'
import {autocompletion, completionKeymap, acceptCompletion} from '@codemirror/autocomplete'
import {sql, MySQL} from '@codemirror/lang-sql'
import {history, historyKeymap, defaultKeymap, indentWithTab} from '@codemirror/commands'
import {bracketMatching, syntaxHighlighting, HighlightStyle} from '@codemirror/language'
import {tags} from '@lezer/highlight'

const highlight = HighlightStyle.define([
  {tag:tags.keyword, color:'#2757bb', fontWeight:600},
  {tag:[tags.string, tags.special(tags.string)], color:'#a83d19'},
  {tag:[tags.number, tags.bool, tags.null], color:'#9e372f'},
  {tag:tags.comment, color:'#63747a', fontStyle:'italic'},
  {tag:[tags.name, tags.variableName], color:'#11665e'},
  {tag:tags.operator, color:'#944318'}
])

export function makeEditor(parent, save, run) {
  const language = new Compartment()
  let schema = {}
  const dialect = () => sql({dialect:MySQL, schema, upperCaseKeywords:true})
  const state = doc => EditorState.create({doc, extensions:[
    language.of(dialect()), lineNumbers(), history(), bracketMatching(), drawSelection(),
    highlightActiveLine(), highlightActiveLineGutter(), syntaxHighlighting(highlight),
    EditorView.lineWrapping, EditorView.contentAttributes.of({'aria-label':'SQL 代码', spellcheck:'false', autocorrect:'off', autocapitalize:'off'}),
    EditorView.updateListener.of(update => {
      if (update.docChanged) save(update.state.doc.toString())
    }),
    autocompletion({activateOnTyping:true, defaultKeymap:false}),
    keymap.of([{key:'Mod-Enter', run:() => {run();return true}},
      ...completionKeymap, {key:'Tab',run:acceptCompletion}, ...defaultKeymap, ...historyKeymap, indentWithTab])
  ]})
  const view = new EditorView({parent, state:state('')})
  return {
    load(doc) { view.setState(state(doc)) },
    replace(doc) {
      view.dispatch({changes:{from:0,to:view.state.doc.length,insert:doc}, selection:{anchor:doc.length}})
      view.focus()
    },
    insert(text) { view.dispatch(view.state.replaceSelection(text)); view.focus() },
    setTables(tables) {
      schema = Object.fromEntries(tables.map(t => [t.name,t.columns.map(c => c.name)]))
      view.dispatch({effects:language.reconfigure(dialect())})
    },
    sql() {
      const {from,to} = view.state.selection.main
      return view.state.sliceDoc(from,to).trim() || view.state.doc.toString()
    }
  }
}
