/** @type {import('../../types.js').AXObjectModelDefinition} */
const DateRole = {
  relatedConcepts: [
    {
      module: 'HTML',
      concept: {
        name: 'input',
        attributes: [
          {
            name: 'type',
            value: 'date',
          },
        ],
      },
    },
  ],
  type: 'widget',
};

export default DateRole;
