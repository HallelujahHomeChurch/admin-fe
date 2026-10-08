import {useState} from 'react'
import {render,screen} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {createMemoryRouter,Link,RouterProvider} from 'react-router-dom'
import {beforeEach,expect,it} from 'vitest'
import {LocaleProvider} from '../preferences/locale-context'
import {useUnsavedChanges} from './use-unsaved-changes'

function Editor(){
 const [value,setValue]=useState('saved'),[open,setOpen]=useState(true)
 const guard=useUnsavedChanges(value!=='saved')
 return <><input aria-label="Draft" value={value} onChange={e=>setValue(e.target.value)}/><Link to="/list">Back</Link><button onClick={()=>guard.confirmDiscard(()=>setOpen(false))}>Close editor</button><button onClick={()=>{setValue('saved');guard.allowNavigation(()=>router.navigate('/list'))}}>Save and leave</button>{open&&<span>Editor open</span>}{guard.dialog}</>
}
let router:ReturnType<typeof createMemoryRouter>
function mount(){router=createMemoryRouter([{path:'/edit',element:<Editor/>},{path:'/list',element:<h1>List</h1>}],{initialEntries:['/list','/edit'],initialIndex:1});return render(<LocaleProvider><RouterProvider router={router}/></LocaleProvider>)}
beforeEach(()=>{document.cookie='hhc_admin_locale=en; Path=/'})
it('keeps drafts on cancelled route navigation and leaves on explicit discard',async()=>{
 mount();await userEvent.clear(screen.getByLabelText('Draft'));await userEvent.type(screen.getByLabelText('Draft'),'changed');await userEvent.click(screen.getByText('Back'))
 expect(await screen.findByRole('alertdialog',{name:'Discard unsaved changes?'})).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));expect(screen.getByLabelText('Draft')).toHaveValue('changed')
 await userEvent.click(screen.getByText('Back'));await userEvent.click(screen.getByRole('button',{name:'Discard changes'}));expect(await screen.findByRole('heading',{name:'List'})).toBeInTheDocument()
})
it('protects browser back and unload only while dirty',async()=>{
 mount();const clean=new Event('beforeunload',{cancelable:true});window.dispatchEvent(clean);expect(clean.defaultPrevented).toBe(false)
 await userEvent.type(screen.getByLabelText('Draft'),'!');const dirty=new Event('beforeunload',{cancelable:true});window.dispatchEvent(dirty);expect(dirty.defaultPrevented).toBe(true)
 void router.navigate(-1);expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));await userEvent.clear(screen.getByLabelText('Draft'));await userEvent.type(screen.getByLabelText('Draft'),'saved')
 const restored=new Event('beforeunload',{cancelable:true});window.dispatchEvent(restored);expect(restored.defaultPrevented).toBe(false)
})
it('confirms local dismissal and preserves the editor on cancel',async()=>{
 mount();await userEvent.type(screen.getByLabelText('Draft'),'!');await userEvent.click(screen.getByText('Close editor'));expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
 await userEvent.click(screen.getByRole('button',{name:'Keep editing'}));expect(screen.getByText('Editor open')).toBeInTheDocument()
 await userEvent.click(screen.getByText('Close editor'));await userEvent.click(screen.getByRole('button',{name:'Discard changes'}));expect(screen.queryByText('Editor open')).not.toBeInTheDocument()
})
it('allows intentional navigation immediately after successful save',async()=>{
 mount();await userEvent.type(screen.getByLabelText('Draft'),'!');await userEvent.click(screen.getByText('Save and leave'));expect(await screen.findByRole('heading',{name:'List'})).toBeInTheDocument();expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})
