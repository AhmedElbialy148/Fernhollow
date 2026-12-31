'use client'
import GlassLoginForm from '@/features/login/components/glass-login-form'
import '@/features/login/styles/login-background.css'
import BlurGrid from '@/features/login/components/blur-grid'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks'
import PrimaryButton from '@/components/design/primary-button'
import { DEMO_MODE, DEMO_PERSONAS, type DemoPersona } from '@/lib/demo'
// import '../features/login/styles/login-background.css'
// import '../features/login/styles/login-background-light.css'
import '../features/login/styles/main-background.css'

const page = () => {
  const router = useRouter()
  const { login, loginAsDemo, isLoading, error } = useAuth()

  const handleSubmit = async (email: string, password: string) => {    
    const user = await login({ email, password });
    
    if (user) {
      router.push("/dashboard");
    } else {
      console.error('[LoginForm] Login failed');
    }
  }

  const handleDemo = async (persona: DemoPersona) => {
    if (await loginAsDemo(persona)) router.push('/dashboard')
  }

  return (
    <div className='flex h-[100svh] w-full items-center justify-start 
    bg-background
    flex-row'>
            

            {/* <div className='absolute inset-0 login-background-light dark:hidden z-0 left-[30%] blur-3xl opacity-40 lg:opacity-70'></div> */}
            {/* <div className='absolute inset-0 login-background-dark hidden dark:block z-0'></div> */}
            <div className='absolute inset-0 main-background opacity-80 dark:opacity-40 block z-0'></div>

            <div className='absolute inset-0 z-1'>
                <BlurGrid />
            </div>

            <div className='w-full lg:w-[50%] h-full flex flex-col items-center justify-center z-[10] relative'>
                
                {/* Form */}
                <div className='w-[340px] flex flex-col items-center justify-center'>

                    {/* Logo */}
                    <div className='mx-auto mb-8'>
                        <Image src='/images/fernhollow-logo-full.png' alt='logo' width={200} height={100} />
                    </div>

                    <GlassLoginForm
                        theme='dark'
                        size='md'
                        labelPosition='top'
                        onSubmit={handleSubmit}
                        isLoading={isLoading}
                        error={error}
                    />

                    {DEMO_MODE && (
                        <div className='mt-6 flex w-full flex-col gap-2 border-t border-foreground/10 pt-6'>
                            <p className='text-center text-xs text-foreground/70'>
                                Portfolio demo with fictional data. Feel free to edit: changes are reset daily.
                            </p>
                            {(Object.keys(DEMO_PERSONAS) as DemoPersona[]).map((persona) => (
                                <PrimaryButton
                                    key={persona}
                                    type='button'
                                    variant='secondary'
                                    disabled={isLoading}
                                    onClick={() => handleDemo(persona)}
                                >
                                    {DEMO_PERSONAS[persona].label}
                                </PrimaryButton>
                            ))}
                        </div>
                    )}
                </div>
            </div>


            



    </div>
  )
}

export default page