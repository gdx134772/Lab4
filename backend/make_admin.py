from app import app, db, User


TARGET_EMAIL = "jan@test.pl"

with app.app_context():
    user = User.query.filter_by(email=TARGET_EMAIL).first()
    if user:
        user.role = "admin"
        db.session.commit()
        print(f"Sukces! Użytkownik {TARGET_EMAIL} jest teraz administratorem.")
    else:
        print(f"Błąd: Nie znaleziono użytkownika {TARGET_EMAIL}")