-- Drop existing problematic policies
DROP POLICY IF EXISTS "Room members viewable by room participants" ON public.room_members;
DROP POLICY IF EXISTS "Users can join public rooms" ON public.room_members;

-- Create security definer function to check room membership
CREATE OR REPLACE FUNCTION public.is_room_member(_room_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.room_members
    WHERE room_id = _room_id AND user_id = _user_id
  )
$$;

-- Create security definer function to check if user is banned
CREATE OR REPLACE FUNCTION public.is_user_banned(_room_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.room_members
    WHERE room_id = _room_id AND user_id = _user_id AND is_banned = TRUE
  )
$$;

-- Recreate policies using security definer functions
CREATE POLICY "Room members viewable by room participants"
  ON public.room_members FOR SELECT
  TO authenticated
  USING (public.is_room_member(room_id, auth.uid()));

CREATE POLICY "Users can join public rooms"
  ON public.room_members FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id AND
    NOT public.is_user_banned(room_id, auth.uid())
  );