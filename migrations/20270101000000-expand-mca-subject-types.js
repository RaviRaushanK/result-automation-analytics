'use strict';

const SUBJECT_TYPES = ['theory', 'lab', 'project', 'internship', 'seminar', 'dissertation', 'viva'];
const LEGACY_SUBJECT_TYPES = ['theory', 'lab', 'project'];

module.exports = {
  async up(queryInterface, Sequelize) {
    const type = Sequelize.ENUM(...SUBJECT_TYPES);
    await queryInterface.changeColumn('subjects', 'subject_type', { type, allowNull: false });
    await queryInterface.changeColumn('academic_courses', 'subject_type', { type, allowNull: false });
  },

  async down(queryInterface, Sequelize) {
    const [subjectRows] = await queryInterface.sequelize.query(
      "SELECT COUNT(*) AS count FROM subjects WHERE subject_type NOT IN ('theory', 'lab', 'project')"
    );
    const [courseRows] = await queryInterface.sequelize.query(
      "SELECT COUNT(*) AS count FROM academic_courses WHERE subject_type NOT IN ('theory', 'lab', 'project')"
    );
    if (Number(subjectRows[0].count) || Number(courseRows[0].count)) {
      throw new Error('Rollback refused: MCA subject types outside the legacy enum are in use.');
    }
    const type = Sequelize.ENUM(...LEGACY_SUBJECT_TYPES);
    await queryInterface.changeColumn('subjects', 'subject_type', { type, allowNull: false });
    await queryInterface.changeColumn('academic_courses', 'subject_type', { type, allowNull: false });
  }
};
