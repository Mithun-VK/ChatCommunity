import { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { signInWithEmail, signUpWithEmail, supabase } from "@/integrations/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/hooks/use-toast"
import { MessageSquare, Loader2, Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react"

interface ValidationError {
  field: string
  message: string
}

const Auth = () => {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showSignUpPassword, setShowSignUpPassword] = useState(false)
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([])
  const [activeTab, setActiveTab] = useState("signin")

  // Check if user is already logged in
  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        navigate("/")
      }
    }
    checkAuth()
  }, [navigate])

  /**
   * Validate sign in form
   */
  const validateSignIn = (email: string, password: string): boolean => {
    const errors: ValidationError[] = []

    if (!email) {
      errors.push({ field: "email", message: "Email is required" })
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ field: "email", message: "Please enter a valid email" })
    }

    if (!password) {
      errors.push({ field: "password", message: "Password is required" })
    }

    setValidationErrors(errors)
    return errors.length === 0
  }

  /**
   * Validate sign up form
   */
  const validateSignUp = (
    username: string,
    email: string,
    password: string,
    confirmPassword: string
  ): boolean => {
    const errors: ValidationError[] = []

    if (!username) {
      errors.push({ field: "username", message: "Username is required" })
    } else if (username.length < 3) {
      errors.push({ field: "username", message: "Username must be at least 3 characters" })
    } else if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      errors.push({
        field: "username",
        message: "Username can only contain letters, numbers, underscores, and hyphens",
      })
    }

    if (!email) {
      errors.push({ field: "email", message: "Email is required" })
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ field: "email", message: "Please enter a valid email" })
    }

    if (!password) {
      errors.push({ field: "password", message: "Password is required" })
    } else if (password.length < 6) {
      errors.push({ field: "password", message: "Password must be at least 6 characters" })
    }

    if (!confirmPassword) {
      errors.push({ field: "confirmPassword", message: "Please confirm your password" })
    } else if (password !== confirmPassword) {
      errors.push({ field: "confirmPassword", message: "Passwords do not match" })
    }

    setValidationErrors(errors)
    return errors.length === 0
  }

  /**
   * Handle sign in
   */
  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const formData = new FormData(e.currentTarget)
    const email = (formData.get("email") as string).trim()
    const password = formData.get("password") as string

    if (!validateSignIn(email, password)) {
      return
    }

    setLoading(true)

    try {
      const result = await signInWithEmail(email, password)

      if (!result.success) {
        const errorMessage = result.error instanceof Error ? result.error.message : "Sign in failed"

        toast({
          title: "Sign in failed",
          description: errorMessage,
          variant: "destructive",
        })
      } else {
        toast({
          title: "Signed in successfully!",
          description: "Redirecting to dashboard...",
        })

        // Small delay to show toast
        setTimeout(() => {
          navigate("/")
        }, 500)
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "An unexpected error occurred",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  /**
   * Handle sign up
   */
  const handleSignUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const formData = new FormData(e.currentTarget)
    const username = (formData.get("username") as string).trim()
    const email = (formData.get("email") as string).trim()
    const password = formData.get("password") as string
    const confirmPassword = formData.get("confirmPassword") as string

    if (!validateSignUp(username, email, password, confirmPassword)) {
      return
    }

    setLoading(true)

    try {
      // Sign up with Supabase
      const result = await signUpWithEmail(email, password)

      if (!result.success) {
        const errorMessage = result.error instanceof Error ? result.error.message : "Sign up failed"

        toast({
          title: "Sign up failed",
          description: errorMessage,
          variant: "destructive",
        })
      } else {
        // Create profile in database
        const { error: profileError } = await supabase.from("profiles").insert({
          id: result.user?.id,
          username,
          display_name: username,
          status: "online",
        })

        if (profileError) throw profileError

        toast({
          title: "Account created successfully!",
          description: "You can now sign in with your email and password.",
        })

        // Switch to sign in tab
        setActiveTab("signin")
        ;(e.currentTarget as HTMLFormElement).reset()
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "An unexpected error occurred",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  /**
   * Get error for specific field
   */
  const getFieldError = (field: string): string | undefined => {
    return validationErrors.find((e) => e.field === field)?.message
  }

  /**
   * Render form field with error
   */
  const renderField = (
    id: string,
    label: string,
    name: string,
    type: string = "text",
    placeholder: string = "",
    required: boolean = true,
    disabled: boolean = false,
    showPasswordToggle: boolean = false,
    onPasswordToggle?: () => void,
    showPassword?: boolean
  ) => {
    const error = getFieldError(name)

    return (
      <div className="space-y-2">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
          {required && <span className="text-destructive ml-1">*</span>}
        </Label>
        <div className="relative">
          <Input
            id={id}
            name={name}
            type={showPasswordToggle && showPassword ? "text" : type}
            placeholder={placeholder}
            className={`rounded-xl h-11 pr-10 ${error ? "border-destructive focus:border-destructive" : ""}`}
            required={required}
            disabled={disabled}
            minLength={name.includes("password") && type === "password" ? 6 : undefined}
          />

          {showPasswordToggle && (
            <button
              type="button"
              onClick={onPasswordToggle}
              disabled={disabled}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {error && (
          <div className="flex items-center gap-2 text-xs text-destructive mt-1">
            <AlertCircle className="w-3 h-3 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative overflow-hidden">
      {/* Background Effects */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-background to-accent/10" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(147,51,234,0.1),transparent)]" />

      {/* Animated circles */}
      <div className="absolute top-20 left-10 w-40 h-40 rounded-full bg-primary/5 blur-3xl animate-pulse" />
      <div className="absolute bottom-20 right-10 w-40 h-40 rounded-full bg-accent/5 blur-3xl animate-pulse" style={{ animationDelay: "1s" }} />

      {/* Card */}
      <Card className="w-full max-w-md border-border bg-card/80 backdrop-blur-xl rounded-2xl shadow-2xl relative z-10 animate-slide-up">
        {/* Header */}
        <CardHeader className="text-center space-y-6 pb-8">
          <div className="mx-auto w-20 h-20 rounded-2xl bg-gradient-to-br from-primary via-accent to-primary shadow-lg flex items-center justify-center">
            <MessageSquare className="w-10 h-10 text-primary-foreground" />
          </div>
          <div className="space-y-2">
            <CardTitle className="text-4xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Chat Server
            </CardTitle>
            <CardDescription className="text-base">
              Multithreaded real-time messaging with OS concepts
            </CardDescription>
          </div>
        </CardHeader>

        {/* Content */}
        <CardContent className="pb-8">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            {/* Tabs List */}
            <TabsList className="grid w-full grid-cols-2 mb-8 p-1 bg-muted/50 rounded-xl h-12">
              <TabsTrigger value="signin" className="rounded-lg font-semibold">
                Sign In
              </TabsTrigger>
              <TabsTrigger value="signup" className="rounded-lg font-semibold">
                Sign Up
              </TabsTrigger>
            </TabsList>

            {/* Sign In Tab */}
            <TabsContent value="signin" className="space-y-4">
              <form onSubmit={handleSignIn} className="space-y-4">
                {renderField(
                  "signin-email",
                  "Email Address",
                  "email",
                  "email",
                  "user@example.com",
                  true,
                  loading
                )}

                {renderField(
                  "signin-password",
                  "Password",
                  "password",
                  "password",
                  "••••••••",
                  true,
                  loading,
                  true,
                  () => setShowPassword(!showPassword),
                  showPassword
                )}

                <Button
                  type="submit"
                  className="w-full bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity rounded-xl h-12 font-semibold text-base mt-6"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      Sign In
                    </>
                  )}
                </Button>
              </form>

              {/* Sign In Help Text */}
              <p className="text-xs text-muted-foreground text-center">
                Don't have an account?{" "}
                <button
                  onClick={() => {
                    setActiveTab("signup")
                    setValidationErrors([])
                  }}
                  className="text-primary hover:underline font-semibold"
                >
                  Create one
                </button>
              </p>
            </TabsContent>

            {/* Sign Up Tab */}
            <TabsContent value="signup" className="space-y-4">
              <form onSubmit={handleSignUp} className="space-y-4">
                {renderField(
                  "signup-username",
                  "Username",
                  "username",
                  "text",
                  "john_doe",
                  true,
                  loading
                )}

                {renderField(
                  "signup-email",
                  "Email Address",
                  "email",
                  "email",
                  "user@example.com",
                  true,
                  loading
                )}

                {renderField(
                  "signup-password",
                  "Password",
                  "password",
                  "password",
                  "••••••••",
                  true,
                  loading,
                  true,
                  () => setShowSignUpPassword(!showSignUpPassword),
                  showSignUpPassword
                )}

                {renderField(
                  "signup-confirmPassword",
                  "Confirm Password",
                  "confirmPassword",
                  "password",
                  "••••••••",
                  true,
                  loading,
                  true,
                  () => setShowSignUpPassword(!showSignUpPassword),
                  showSignUpPassword
                )}

                {/* Password Requirements */}
                <div className="p-3 bg-muted/50 rounded-lg text-xs text-muted-foreground space-y-1">
                  <p className="font-semibold">Password requirements:</p>
                  <ul className="list-disc list-inside space-y-1 opacity-75">
                    <li>Minimum 6 characters</li>
                    <li>Must include letters and numbers</li>
                  </ul>
                </div>

                <Button
                  type="submit"
                  className="w-full bg-gradient-to-r from-primary to-accent hover:opacity-90 transition-opacity rounded-xl h-12 font-semibold text-base mt-6"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Creating account...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      Create Account
                    </>
                  )}
                </Button>
              </form>

              {/* Sign Up Help Text */}
              <p className="text-xs text-muted-foreground text-center">
                Already have an account?{" "}
                <button
                  onClick={() => {
                    setActiveTab("signin")
                    setValidationErrors([])
                  }}
                  className="text-primary hover:underline font-semibold"
                >
                  Sign in here
                </button>
              </p>
            </TabsContent>
          </Tabs>

          {/* Features Info */}
          <div className="mt-8 pt-8 border-t border-border">
            <p className="text-xs text-muted-foreground text-center font-semibold mb-4">
              Powered by
            </p>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="text-xs">
                <div className="text-lg font-bold text-primary">4</div>
                <div className="text-muted-foreground">Workers</div>
              </div>
              <div className="text-xs">
                <div className="text-lg font-bold text-accent">∞</div>
                <div className="text-muted-foreground">Messages</div>
              </div>
              <div className="text-xs">
                <div className="text-lg font-bold text-primary">0</div>
                <div className="text-muted-foreground">Deadlocks</div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default Auth
