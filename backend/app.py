import os
from flask import Flask, request, jsonify
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity, get_jwt
from flask_bcrypt import Bcrypt
from datetime import timedelta, datetime
import uuid

app = Flask(__name__)

# Konfiguracja
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///todo.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['JWT_SECRET_KEY'] = 'super-tajny-klucz-zmien-go'
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(hours=24) # Wydłużony czas sesji

db = SQLAlchemy(app)
CORS(app)
jwt = JWTManager(app)
bcrypt = Bcrypt(app)

# --- MODELE ---

class User(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(128), nullable=False)
    role = db.Column(db.String(20), default='user')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    tasks = db.relationship('Task', backref='owner', lazy=True, cascade="all, delete-orphan")

class Task(db.Model):
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    title = db.Column(db.String(200), nullable=False)
    completed = db.Column(db.Boolean, default=False)
    user_id = db.Column(db.String(36), db.ForeignKey('user.id'), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # NOWE POLA
    due_date = db.Column(db.String(20), nullable=True) # Format YYYY-MM-DD
    priority = db.Column(db.String(20), default='Normalny') # Niski, Normalny, Wysoki
    category = db.Column(db.String(50), default='Ogólne') # Praca, Dom, etc.

with app.app_context():
    db.create_all()

# --- ENDPOINTY (Skrócone do zmian) ---

@app.route('/auth/register', methods=['POST'])
def register():
    data = request.get_json()
    if User.query.filter_by(email=data.get('email')).first():
        return jsonify({"error": "Użytkownik już istnieje"}), 400
    hashed_pw = bcrypt.generate_password_hash(data.get('password')).decode('utf-8')
    new_user = User(email=data.get('email'), password_hash=hashed_pw, role='user')
    db.session.add(new_user)
    db.session.commit()
    return jsonify({"message": "Utworzono konto"}), 201

@app.route('/auth/login', methods=['POST'])
def login():
    data = request.get_json()
    user = User.query.filter_by(email=data.get('email')).first()
    if user and bcrypt.check_password_hash(user.password_hash, data.get('password')):
        token = create_access_token(identity=user.id, additional_claims={"user_role": user.role})
        return jsonify({"token": token, "user": {"id": user.id, "email": user.email, "role": user.role}}), 200
    return jsonify({"error": "Błędne dane"}), 401

@app.route('/tasks', methods=['GET'])
@jwt_required()
def get_tasks():
    current_user_id = get_jwt_identity()
    claims = get_jwt()
    
    if claims.get("user_role") == 'admin':
        tasks = Task.query.all()
    else:
        tasks = Task.query.filter_by(user_id=current_user_id).all()

    output = []
    for task in tasks:
        output.append({
            "id": task.id,
            "title": task.title,
            "completed": task.completed,
            "due_date": task.due_date,   # Nowe pole
            "priority": task.priority,   # Nowe pole
            "category": task.category,   # Nowe pole
            "user_id": task.user_id
        })
    return jsonify(output), 200

@app.route('/tasks', methods=['POST'])
@jwt_required()
def create_task():
    current_user_id = get_jwt_identity()
    data = request.get_json()
    
    if not data.get('title'):
        return jsonify({"error": "Tytuł jest wymagany"}), 400

    new_task = Task(
        title=data['title'],
        user_id=current_user_id,
        due_date=data.get('due_date'), # Pobieramy datę
        priority=data.get('priority', 'Normalny'), # Pobieramy priorytet
        category=data.get('category', 'Ogólne') # Pobieramy kategorię
    )
    db.session.add(new_task)
    db.session.commit()

    return jsonify({"message": "Zadanie dodane"}), 201

@app.route('/tasks/<task_id>', methods=['PATCH'])
@jwt_required()
def update_task(task_id):
    current_user_id = get_jwt_identity()
    claims = get_jwt()
    task = Task.query.get(task_id)
    
    if not task: return jsonify({"error": "Nie znaleziono"}), 404
    
    # Sprawdzenie uprawnień
    if task.user_id != current_user_id and claims.get("user_role") != 'admin':
        return jsonify({"error": "Brak dostępu"}), 403

    data = request.get_json()
    
    # Aktualizacja pól, jeśli zostały przesłane
    if 'title' in data: task.title = data['title']
    if 'completed' in data: task.completed = data['completed']
    if 'due_date' in data: task.due_date = data['due_date']
    if 'priority' in data: task.priority = data['priority']
    if 'category' in data: task.category = data['category']
    
    db.session.commit()
    return jsonify({"success": True}), 200

@app.route('/tasks/<task_id>', methods=['DELETE'])
@jwt_required()
def delete_task(task_id):
    current_user_id = get_jwt_identity()
    claims = get_jwt()
    task = Task.query.get(task_id)

    if not task: return jsonify({"error": "Nie znaleziono"}), 404
    if task.user_id != current_user_id and claims.get("user_role") != 'admin':
        return jsonify({"error": "Brak dostępu"}), 403

    db.session.delete(task)
    db.session.commit()
    return '', 204

@app.route('/admin/users', methods=['GET'])
@jwt_required()
def get_users():
    if get_jwt().get("user_role") != 'admin': return jsonify({"error": "Admin required"}), 403
    users = User.query.all()
    return jsonify([{"id": u.id, "email": u.email, "role": u.role} for u in users]), 200

@app.route('/admin/users/<user_id>', methods=['DELETE'])
@jwt_required()
def delete_user(user_id):
    if get_jwt().get("user_role") != 'admin': return jsonify({"error": "Admin required"}), 403
    user = User.query.get(user_id)
    if user:
        db.session.delete(user)
        db.session.commit()
    return '', 204

if __name__ == '__main__':
    app.run(debug=True, port=3000)