update profiles set peran = 'pemilik'
where id = (select id from auth.users where email = 'satria@gmail.com');